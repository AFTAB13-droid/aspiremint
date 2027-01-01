import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkRateLimit } from "@/services/otpService";
import connectToDatabase from "@/lib/db";
import type {
  AspectFilterInfo,
  FlipkartReview,
} from "@/modules/review-finder/types";
import { resolveFlipkartUrl } from "@/modules/review-finder/urlParser";
import {
  fetchFlipkartProductMeta,
  fetchFlipkartReviewPage,
  fetchReviewByPermalinkRef,
} from "@/modules/review-finder/flipkartClient";
import {
  getCachedReviewSnapshot,
  setCachedReviewSnapshot,
} from "@/modules/review-finder/reviewCache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GUEST_MAX_REVIEWS = 150;
const MEMBER_MAX_REVIEWS = 1200;

interface ScanChannel {
  key: string;
  pid: string;
  sort: string;
  cb: boolean;
  maxPages: number;
  aspectPath?: string;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const targetUrl = searchParams.get("url")?.trim();
  const session = await getServerSession(authOptions).catch(() => null);
  const isAuthenticated = Boolean(session?.user?.id);
  const forceFresh = isAuthenticated && searchParams.get("fresh") === "1";

  if (!targetUrl) {
    return NextResponse.json(
      { success: false, message: "A valid Flipkart product URL is required." },
      { status: 400 }
    );
  }

  const urlInfo = await resolveFlipkartUrl(targetUrl);
  if (!urlInfo || !urlInfo.pid) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Could not identify a valid Flipkart Product ID (PID). Please check your link.",
      },
      { status: 400 }
    );
  }

  const { pid, slug, itm } = urlInfo;

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const startedAt = Date.now();
      let closed = false;

      const sendEvent = (data: any) => {
        if (closed || req.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {}
      };

      try {
        sendEvent({
          type: "init",
          pid,
          slug,
          itm,
        });

        if (!isAuthenticated) {
          const forwarded = req.headers.get("x-forwarded-for") || "";
          const clientIp =
            forwarded.split(",")[0]?.trim() ||
            req.headers.get("x-real-ip") ||
            "guest";
          const guestLimit = await checkRateLimit(
            `rf_guest_scan:${clientIp}`,
            25,
            900
          );
          if (!guestLimit.allowed) {
            sendEvent({
              type: "error",
              msg: `Guest rate limit reached. Log in or register for unlimited scans, or retry in ${guestLimit.waitMins} minute(s).`,
            });
            closed = true;
            controller.close();
            return;
          }
        }

        // 0. Fast-path Upstash Redis Cache (< 150ms for repeat scans, 0 Flipkart load)
        if (!forceFresh) {
          const cached = await getCachedReviewSnapshot(pid);
          if (
            cached &&
            cached.reviews.length > 0 &&
            (!isAuthenticated || !cached.isGuestPartial)
          ) {
            const visibleSlice = isAuthenticated
              ? cached.reviews
              : cached.reviews.slice(0, GUEST_MAX_REVIEWS);
            const guestCapped =
              !isAuthenticated &&
              (cached.reviews.length > GUEST_MAX_REVIEWS ||
                cached.totalReviews > visibleSlice.length);

            sendEvent({
              type: "log",
              msg: isAuthenticated
                ? "Loaded from instant AspireMint cache..."
                : "Loaded from instant cache (Guest Preview)...",
            });
            sendEvent({
              type: "meta",
              total_reviews: cached.totalReviews,
              variantPids: cached.variantPids,
              product: cached.product,
              fromCache: true,
              guestCapped,
            });
            const CHUNK = 50;
            for (let i = 0; i < visibleSlice.length; i += CHUNK) {
              sendEvent({
                type: "batch",
                reviews: visibleSlice.slice(i, i + CHUNK),
              });
            }
            sendEvent({
              type: "done",
              totalLoaded: visibleSlice.length,
              totalReported: cached.totalReviews,
              slotsScanned: 0,
              durationMs: Date.now() - startedAt,
              variantPids: cached.variantPids,
              fromCache: true,
              guestCapped,
            });
            closed = true;
            controller.close();
            return;
          }
        }

        sendEvent({
          type: "log",
          msg: "Discovering product catalog & verified sibling PIDs...",
        });

        // 1. Fetch Metadata + Page 1 (Recent & Helpful) concurrently
        let scannedSlots = 2;
        const [meta, page1Recent, page1Helpful] = await Promise.all([
          fetchFlipkartProductMeta(pid, slug, itm),
          fetchFlipkartReviewPage(pid, slug, itm, 1, "MOST_RECENT"),
          fetchFlipkartReviewPage(pid, slug, itm, 1, "MOST_HELPFUL"),
        ]);

        if (req.signal.aborted) {
          closed = true;
          controller.close();
          return;
        }

        // Strict variant PID aggregation (no unrelated accessories)
        const variantPidSet = new Set<string>([pid]);
        meta?.variantPids?.forEach((p) => variantPidSet.add(p));
        page1Recent.variantPids?.forEach((p) => variantPidSet.add(p));
        page1Helpful.variantPids?.forEach((p) => variantPidSet.add(p));
        const variantPids = Array.from(variantPidSet);

        const aspectMap = new Map<string, AspectFilterInfo>();
        meta?.aspectUrls?.forEach((a) => aspectMap.set(a.aid, a));
        page1Recent.aspectUrls?.forEach((a) => aspectMap.set(a.aid, a));
        page1Helpful.aspectUrls?.forEach((a) => aspectMap.set(a.aid, a));
        const aspectUrls = Array.from(aspectMap.values());

        let totalReviewsReported =
          page1Recent.totalReviews ||
          page1Helpful.totalReviews ||
          meta?.totalReviews ||
          0;
        let finalImageUrl = meta?.imageUrl || "";
        let finalPrice = meta?.price;
        let finalMrp = meta?.mrp;
        let finalDiscount = meta?.discount;
        let finalAssured = Boolean(meta?.fAssured);
        let finalTitle =
          (page1Recent.productTitle &&
          page1Recent.productTitle.toLowerCase() !== "product"
            ? page1Recent.productTitle
            : "") ||
          (meta?.title && meta.title.toLowerCase() !== "product" ? meta.title : "") ||
          (slug && slug !== "product"
            ? slug
                .split("-")
                .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                .join(" ")
            : "Product");

        // Bulletproof Tier 2: If product image or price missing (e.g. AWS datacenter IP blocked api/4),
        // enrich directly from the first discovered <PID>:<N> review permalink JSON (~150ms, never Akamai-blocked!)
        const seedReviews = [...page1Recent.reviews, ...page1Helpful.reviews];
        const firstRef = seedReviews.find((r) => r.ref)?.ref;
        if ((!finalImageUrl || !finalPrice) && firstRef) {
          const probe = await fetchReviewByPermalinkRef(firstRef);
          if (probe.productMeta) {
            if (!finalImageUrl && probe.productMeta.imageUrl) {
              finalImageUrl = probe.productMeta.imageUrl;
            }
            if (!finalPrice && probe.productMeta.price) {
              finalPrice = probe.productMeta.price;
            }
            if (!finalMrp && probe.productMeta.mrp) {
              finalMrp = probe.productMeta.mrp;
            }
            if (!finalDiscount && probe.productMeta.discount) {
              finalDiscount = probe.productMeta.discount;
            }
            if (probe.productMeta.fAssured !== undefined) {
              finalAssured = probe.productMeta.fAssured;
            }
            if (
              probe.productMeta.title &&
              (!finalTitle || finalTitle === "Flipkart Verified Product" || finalTitle === "Product")
            ) {
              finalTitle = probe.productMeta.title;
            }
          }
        }

        // Tier 3 Database Fallback if external image still missing
        if (!finalImageUrl) {
          try {
            await connectToDatabase();
            const { ActiveDeal } = await import("@/modules/brand/deal.model");
            const { Order } = await import("@/modules/order/order.model");

            const deal = await ActiveDeal.findOne({
              $or: [
                { productLink: { $regex: pid, $options: "i" } },
                { productCode: { $regex: pid, $options: "i" } },
              ],
            }).lean();

            if (deal?.productImage) {
              finalImageUrl = deal.productImage;
              if (deal.productDetails && (!finalTitle || finalTitle === "Product")) {
                finalTitle = deal.productDetails;
              }
            }

            if (!finalImageUrl) {
              const order = await Order.findOne({
                productCode: { $regex: pid, $options: "i" },
              }).lean();
              if (order?.amount && !finalPrice) finalPrice = order.amount;
            }
          } catch {}
        }

        if (finalPrice && finalMrp && finalMrp > finalPrice && !finalDiscount) {
          finalDiscount = `${Math.round(((finalMrp - finalPrice) / finalMrp) * 100)}% off`;
        }

        const productPayload = {
          title: finalTitle,
          imageUrl: finalImageUrl,
          price: finalPrice,
          mrp: finalMrp,
          discount: finalDiscount,
          rating: meta?.rating || 4.3,
          fAssured: finalAssured,
          totalReviews: totalReviewsReported,
          totalRatings: meta?.totalRatings || 0,
        };

        sendEvent({
          type: "meta",
          total_reviews: totalReviewsReported,
          total_ratings: meta?.totalRatings || 0,
          rating: meta?.rating || 4.3,
          variantPids,
          aspectCount: aspectUrls.length,
          product: productPayload,
        });

        const seenIds = new Set<string>();
        const seenRefs = new Set<string>();
        const collectedReviews: FlipkartReview[] = [];
        const maxIndexPerPid = new Map<string, number>();

        const registerReview = (r: FlipkartReview): boolean => {
          if (seenIds.has(r.id)) return false;
          seenIds.add(r.id);
          collectedReviews.push(r);
          if (r.ref) seenRefs.add(r.ref);
          if (r.pid && typeof r.index === "number" && r.index > 0) {
            const prev = maxIndexPerPid.get(r.pid) || 0;
            if (r.index > prev) maxIndexPerPid.set(r.pid, r.index);
          }
          if (r.pid && /^[A-Z0-9]{16}$/.test(r.pid)) {
            variantPidSet.add(r.pid);
          }
          return true;
        };

        const initialFresh: FlipkartReview[] = [];
        for (const r of seedReviews) {
          if (!isAuthenticated && seenIds.size >= GUEST_MAX_REVIEWS) break;
          if (registerReview(r)) initialFresh.push(r);
        }

        if (initialFresh.length > 0) {
          sendEvent({ type: "batch", reviews: initialFresh });
          sendEvent({
            type: "progress",
            loaded: seenIds.size,
            total: totalReviewsReported || seenIds.size,
            slotsScanned: scannedSlots,
          });
        } else if (totalReviewsReported === 0) {
          sendEvent({
            type: "error",
            msg: "No public reviews found for this product listing.",
          });
          closed = true;
          controller.close();
          return;
        }

        // 2. Build Scan Channels (Guest uses lightweight core channels capped at 150 reviews to save Vercel quota)
        const MAX_VISIBLE_REVIEWS = isAuthenticated
          ? MEMBER_MAX_REVIEWS
          : GUEST_MAX_REVIEWS;

        const channels: ScanChannel[] = isAuthenticated
          ? [
              { key: "recent", pid, sort: "MOST_RECENT", cb: false, maxPages: 10 },
              { key: "helpful", pid, sort: "MOST_HELPFUL", cb: false, maxPages: 10 },
              { key: "pos", pid, sort: "POSITIVE_FIRST", cb: false, maxPages: 10 },
              { key: "neg", pid, sort: "NEGATIVE_FIRST", cb: false, maxPages: 10 },
              { key: "cb_recent", pid, sort: "MOST_RECENT", cb: true, maxPages: 10 },
              { key: "cb_helpful", pid, sort: "MOST_HELPFUL", cb: true, maxPages: 10 },
              { key: "cb_pos", pid, sort: "POSITIVE_FIRST", cb: true, maxPages: 8 },
              { key: "cb_neg", pid, sort: "NEGATIVE_FIRST", cb: true, maxPages: 8 },
            ]
          : [
              { key: "recent", pid, sort: "MOST_RECENT", cb: false, maxPages: 5 },
              { key: "helpful", pid, sort: "MOST_HELPFUL", cb: false, maxPages: 5 },
              { key: "pos", pid, sort: "POSITIVE_FIRST", cb: false, maxPages: 3 },
              { key: "neg", pid, sort: "NEGATIVE_FIRST", cb: false, maxPages: 3 },
            ];

        if (isAuthenticated) {
          for (const asp of aspectUrls.slice(0, 6)) {
            channels.push({
              key: `asp_${asp.aid}_helpful`,
              pid,
              sort: "MOST_HELPFUL",
              cb: false,
              maxPages: 5,
              aspectPath: asp.url,
            });
            channels.push({
              key: `asp_${asp.aid}_recent`,
              pid,
              sort: "MOST_RECENT",
              cb: false,
              maxPages: 5,
              aspectPath: asp.url,
            });
          }
        }

        const channelState = channels.map((ch) => ({
          ch,
          nextPage: ch.key === "recent" || ch.key === "helpful" ? 2 : 1,
          exhausted: false,
        }));

        let activeDelayMs = 0;
        const CONCURRENCY = isAuthenticated ? 10 : 6;

        let rrCursor = 0;
        const getNextTask = (): { stateIdx: number; page: number } | null => {
          if (req.signal.aborted || seenIds.size >= MAX_VISIBLE_REVIEWS) return null;
          // Early-stop aspect subrequests when product coverage is already strong
          const alreadyStrongCoverage =
            seenIds.size >= 700 ||
            (totalReviewsReported > 0 &&
              totalReviewsReported <= 300 &&
              seenIds.size >= totalReviewsReported);

          const total = channelState.length;
          for (let checked = 0; checked < total; checked++) {
            const idx = (rrCursor + checked) % total;
            const st = channelState[idx];
            if (alreadyStrongCoverage && st.ch.aspectPath) continue;
            if (!st.exhausted && st.nextPage <= st.ch.maxPages) {
              const page = st.nextPage;
              st.nextPage++;
              rrCursor = (idx + 1) % total;
              return { stateIdx: idx, page };
            }
          }
          return null;
        };

        let lastProgressEmit = 0;
        const runWorker = async () => {
          while (!req.signal.aborted && seenIds.size < MAX_VISIBLE_REVIEWS) {
            const task = getNextTask();
            if (!task) break;
            const st = channelState[task.stateIdx];
            if (st.exhausted) continue;

            if (activeDelayMs > 0) {
              await new Promise((r) => setTimeout(r, activeDelayMs));
            }

            const res = await fetchFlipkartReviewPage(
              st.ch.pid,
              slug,
              itm,
              task.page,
              st.ch.sort,
              st.ch.cb,
              st.ch.aspectPath
            );
            scannedSlots++;

            if (res.rateLimited) {
              activeDelayMs = Math.min(800, (activeDelayMs || 150) + 200);
              continue;
            }
            if (activeDelayMs > 0) {
              activeDelayMs = Math.max(0, activeDelayMs - 50);
            }

            if (res.reviews.length === 0) {
              st.exhausted = true;
            } else {
              const freshBatch: FlipkartReview[] = [];
              for (const r of res.reviews) {
                if (seenIds.size >= MAX_VISIBLE_REVIEWS) break;
                if (registerReview(r)) freshBatch.push(r);
              }
              if (freshBatch.length > 0) {
                sendEvent({ type: "batch", reviews: freshBatch });
              }
            }

            const now = Date.now();
            if (now - lastProgressEmit >= 180) {
              lastProgressEmit = now;
              sendEvent({
                type: "progress",
                loaded: seenIds.size,
                total: totalReviewsReported || seenIds.size,
                slotsScanned: scannedSlots,
              });
            }
          }
        };

        sendEvent({
          type: "log",
          msg: `Scanning ${channels.length} channels across ${variantPidSet.size} verified variant PID(s)...`,
        });

        await Promise.all(Array.from({ length: CONCURRENCY }, runWorker));

        // 3. Auto-Tail Recovery ONLY for logged-in members on small listings (<= 260 reported)
        const updatedVariants = Array.from(variantPidSet);
        if (
          isAuthenticated &&
          !req.signal.aborted &&
          totalReviewsReported > 0 &&
          totalReviewsReported <= 260 &&
          seenIds.size < totalReviewsReported
        ) {
          sendEvent({
            type: "log",
            msg: `Recovering hidden tail reviews across ${updatedVariants.length} PID(s)...`,
          });

          const tailTasks: string[] = [];
          for (const vPid of updatedVariants.slice(0, 6)) {
            const knownMax = maxIndexPerPid.get(vPid) || 0;
            const upper = Math.min(
              240,
              Math.max(knownMax + 35, Math.ceil(totalReviewsReported * 0.85))
            );
            for (let n = 1; n <= upper; n++) {
              const ref = `${vPid}:${n}`;
              if (!seenRefs.has(ref)) tailTasks.push(ref);
            }
          }

          let tailIdx = 0;
          const TAIL_CONCURRENCY = 14;
          const pendingBatch: FlipkartReview[] = [];
          const consecutiveMissPerPid = new Map<string, number>();

          const flushBatch = () => {
            if (pendingBatch.length > 0) {
              sendEvent({ type: "batch", reviews: pendingBatch.splice(0) });
              sendEvent({
                type: "progress",
                loaded: seenIds.size,
                total: Math.max(totalReviewsReported, seenIds.size),
                slotsScanned: scannedSlots,
              });
            }
          };

          const tailWorker = async () => {
            while (!req.signal.aborted && tailIdx < tailTasks.length) {
              const ref = tailTasks[tailIdx++];
              const [vPid, nStr] = ref.split(":");
              const nNum = parseInt(nStr, 10);
              const knownMax = maxIndexPerPid.get(vPid) || 0;
              const misses = consecutiveMissPerPid.get(vPid) || 0;
              if (nNum > knownMax && misses >= 30) continue;

              scannedSlots++;
              const probe = await fetchReviewByPermalinkRef(ref);
              if (probe.status === "found" && probe.review) {
                consecutiveMissPerPid.set(vPid, 0);
                if (registerReview(probe.review)) {
                  pendingBatch.push(probe.review);
                  if (pendingBatch.length >= 6) flushBatch();
                }
              } else if (probe.status === "missing") {
                consecutiveMissPerPid.set(vPid, misses + 1);
              }
            }
          };

          await Promise.all(Array.from({ length: TAIL_CONCURRENCY }, tailWorker));
          flushBatch();
        }

        const maxIndexObj: Record<string, number> = {};
        maxIndexPerPid.forEach((v, k) => {
          maxIndexObj[k] = v;
        });

        if (collectedReviews.length > 0 && productPayload.imageUrl) {
          await setCachedReviewSnapshot(
            pid,
            {
              pid,
              variantPids: updatedVariants,
              totalReviews: Math.max(totalReviewsReported, collectedReviews.length),
              product: productPayload,
              reviews: collectedReviews,
              cachedAt: Date.now(),
              isGuestPartial: !isAuthenticated,
            },
            isAuthenticated ? 3600 : 1800
          );
        }

        const durationMs = Date.now() - startedAt;
        const guestCapped =
          !isAuthenticated &&
          (seenIds.size >= GUEST_MAX_REVIEWS ||
            totalReviewsReported > seenIds.size);

        sendEvent({
          type: "done",
          totalLoaded: seenIds.size,
          totalReported: Math.max(totalReviewsReported, seenIds.size),
          slotsScanned: scannedSlots,
          durationMs,
          variantPids: updatedVariants,
          maxIndexPerPid: maxIndexObj,
          guestCapped,
        });
      } catch (err: any) {
        console.error("Review Stream Error:", err);
        sendEvent({
          type: "error",
          msg: err?.message || "Failed to stream reviews.",
        });
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
