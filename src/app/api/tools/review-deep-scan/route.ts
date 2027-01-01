import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkRateLimit } from "@/services/otpService";
import type { FlipkartReview } from "@/modules/review-finder/types";
import { fetchReviewByPermalinkRef } from "@/modules/review-finder/flipkartClient";
import { calibrateVariantTails } from "@/modules/review-finder/tailBoundFinder";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface DeepScanBody {
  action?: "calibrate" | "scan";
  pids?: string[];
  startIndex?: number;
  endIndex?: number;
  direction?: "asc" | "desc";
  pidRanges?: Record<string, { start: number; end: number }>;
  seenRefs?: string[];
  seenIds?: string[];
  maxKnownPerPid?: Record<string, number>;
  autoStopTail?: boolean;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions).catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json(
      {
        success: false,
        code: "AUTH_REQUIRED",
        message: "Please log in or register to unlock Hard Scan (Hidden Reviews).",
      },
      { status: 401 }
    );
  }

  const rateLimit = await checkRateLimit(
    `rf_deep_limit:${session.user.id}`,
    30,
    600
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: `Hard Scan cooldown active. Please try again in ${rateLimit.waitMins} minute(s).`,
      },
      { status: 429 }
    );
  }

  let body: DeepScanBody = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const rawPids = Array.isArray(body.pids) ? body.pids : [];
  const pids = Array.from(
    new Set(
      rawPids
        .map((p) => String(p || "").trim().toUpperCase())
        .filter((p) => /^[A-Z0-9]{10,20}$/.test(p))
    )
  ).slice(0, 10);

  if (pids.length === 0) {
    return NextResponse.json(
      { success: false, message: "At least one valid Flipkart PID is required." },
      { status: 400 }
    );
  }

  // Action 1: Fast O(log N) Tail Calibration (~300-600ms)
  if (body.action === "calibrate") {
    const startedAt = Date.now();
    const tailBounds = await calibrateVariantTails(pids, body.maxKnownPerPid || {});
    return NextResponse.json({
      success: true,
      tailBounds,
      durationMs: Date.now() - startedAt,
    });
  }

  // Action 2: Safe Chunked Deep Scan (max 500 probes per PID per slice so it survives Vercel Free 10s too)
  const globalStart = Math.max(1, Math.floor(Number(body.startIndex) || 1));
  const globalEnd = Math.max(globalStart, Math.floor(Number(body.endIndex) || 1000));
  const direction = body.direction === "desc" ? "desc" : "asc";
  const MAX_SPAN_PER_PID = 1500;

  const seenRefs = new Set<string>(
    (Array.isArray(body.seenRefs) ? body.seenRefs : []).map((r) =>
      String(r).trim().toUpperCase()
    )
  );
  const seenIds = new Set<string>(
    (Array.isArray(body.seenIds) ? body.seenIds : []).map((id) => String(id).trim())
  );
  const autoStopTail = body.autoStopTail !== false;
  const maxKnownPerPid = body.maxKnownPerPid || {};

  const pidConfigs = pids.map((pid) => {
    const custom = body.pidRanges?.[pid];
    const start = Math.max(1, Math.floor(custom?.start || globalStart));
    const rawEnd = Math.max(start, Math.floor(custom?.end || globalEnd));
    const end =
      direction === "desc"
        ? rawEnd
        : Math.min(rawEnd, start + MAX_SPAN_PER_PID - 1);
    const effectiveStart =
      direction === "desc"
        ? Math.max(start, end - MAX_SPAN_PER_PID + 1)
        : start;
    return {
      pid,
      start: effectiveStart,
      end,
      knownMax: Math.max(0, Number(maxKnownPerPid[pid]) || 0),
      consecutiveMisses: 0,
      stoppedEarly: false,
    };
  });

  // Interleave indices across PIDs (top-down for latest reviews or bottom-up)
  const probeQueue: Array<{ cfgIdx: number; index: number; ref: string }> = [];
  const maxSpan = Math.max(...pidConfigs.map((c) => c.end - c.start + 1));

  for (let offset = 0; offset < maxSpan; offset++) {
    for (let cfgIdx = 0; cfgIdx < pidConfigs.length; cfgIdx++) {
      const cfg = pidConfigs[cfgIdx];
      const idxNum = direction === "desc" ? cfg.end - offset : cfg.start + offset;
      if (idxNum >= cfg.start && idxNum <= cfg.end) {
        const ref = `${cfg.pid}:${idxNum}`;
        if (!seenRefs.has(ref)) {
          probeQueue.push({ cfgIdx, index: idxNum, ref });
        }
      }
    }
  }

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
          pids,
          totalProbes: probeQueue.length,
          skippedCount: seenRefs.size,
        });

        if (probeQueue.length === 0) {
          sendEvent({
            type: "done",
            probed: 0,
            totalProbes: 0,
            foundCount: 0,
            durationMs: Date.now() - startedAt,
          });
          closed = true;
          controller.close();
          return;
        }

        let cursor = 0;
        let probed = 0;
        let foundCount = 0;
        let rateLimitHits = 0;
        const CONCURRENCY = 14;
        const pendingReviews: FlipkartReview[] = [];
        let lastProgressAt = 0;

        const flushBatch = () => {
          if (pendingReviews.length > 0) {
            sendEvent({
              type: "batch",
              reviews: pendingReviews.splice(0),
            });
          }
        };

        const worker = async () => {
          while (!req.signal.aborted) {
            if (cursor >= probeQueue.length) break;
            const item = probeQueue[cursor++];
            const cfg = pidConfigs[item.cfgIdx];
            if (cfg.stoppedEarly) continue;

            if (rateLimitHits > 0) {
              await new Promise((r) =>
                setTimeout(r, Math.min(800, rateLimitHits * 150))
              );
            }

            let res = await fetchReviewByPermalinkRef(item.ref);
            if (res.status === "ratelimited") {
              rateLimitHits++;
              await new Promise((r) =>
                setTimeout(r, 450 + Math.random() * 350)
              );
              res = await fetchReviewByPermalinkRef(item.ref);
            }

            probed++;

            if (res.status === "found" && res.review) {
              rateLimitHits = Math.max(0, rateLimitHits - 1);
              cfg.consecutiveMisses = 0;
              if (item.index > cfg.knownMax) cfg.knownMax = item.index;

              if (!seenIds.has(res.review.id)) {
                seenIds.add(res.review.id);
                seenRefs.add(item.ref);
                foundCount++;
                pendingReviews.push(res.review);
                if (pendingReviews.length >= 5) flushBatch();
              }
            } else if (res.status === "missing") {
              cfg.consecutiveMisses++;
              if (
                autoStopTail &&
                direction === "asc" &&
                ((item.index > cfg.knownMax &&
                  cfg.knownMax > 0 &&
                  cfg.consecutiveMisses >= 45) ||
                  (cfg.knownMax === 0 && cfg.consecutiveMisses >= 90))
              ) {
                cfg.stoppedEarly = true;
              }
            }

            const now = Date.now();
            if (now - lastProgressAt >= 200) {
              lastProgressAt = now;
              flushBatch();
              sendEvent({
                type: "progress",
                probed,
                totalProbes: probeQueue.length,
                foundCount,
                currentRef: item.ref,
              });
            }
          }
        };

        await Promise.all(Array.from({ length: CONCURRENCY }, worker));
        flushBatch();

        sendEvent({
          type: "done",
          probed,
          totalProbes: probeQueue.length,
          foundCount,
          durationMs: Date.now() - startedAt,
        });
      } catch (err: any) {
        sendEvent({
          type: "error",
          msg: err?.message || "Deep scan failed.",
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
