import type {
  AspectFilterInfo,
  FlipkartProductMeta,
  FlipkartReview,
  PermalinkProbeResult,
} from "./types";
import {
  formatEpochToFlipkartDate,
  normalizeFlipkartImageUrl,
  parseFlipkartDateMs,
  parseFlipkartRef,
} from "./urlParser";
import {
  extractAspectUrlsFromText,
  extractVariantPidsFromReviewState,
  extractVariantPidsFromSlots,
} from "./variantDiscovery";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": DESKTOP_UA,
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-IN,en;q=0.9",
  "Sec-Ch-Ua":
    '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

const API_HEADERS: Record<string, string> = {
  "User-Agent": DESKTOP_UA,
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-IN,en;q=0.9",
  "X-User-Agent": `${DESKTOP_UA} FKUA/website/42/website/Desktop`,
  Origin: "https://www.flipkart.com",
  Referer: "https://www.flipkart.com/",
};

const productMetaMemoryCache = new Map<string, FlipkartProductMeta>();
let cachedFlipkartCookie = "";
let lastCookieTimestamp = 0;
let shopsyDisabledUntil = 0;

/**
 * Safely parses JSON only when response is truly JSON (guards against Akamai HTML challenge pages).
 */
async function safeParseJson(res: Response): Promise<any | null> {
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const txt = await res.text();
  if (!txt) return null;
  const trimmed = txt.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return null;
  }
  if (ct && !ct.includes("json") && !ct.includes("javascript") && !ct.includes("text/plain")) {
    return null;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

export async function getFlipkartSessionCookie(forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && cachedFlipkartCookie && now - lastCookieTimestamp < 12 * 60 * 1000) {
    return cachedFlipkartCookie;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch("https://www.flipkart.com/", {
      headers: {
        "User-Agent": DESKTOP_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const setCookies = (res.headers as any).getSetCookie
      ? (res.headers as any).getSetCookie()
      : res.headers.get("set-cookie")
      ? [res.headers.get("set-cookie")!]
      : [];

    if (setCookies.length > 0) {
      cachedFlipkartCookie = setCookies
        .map((c: string) => c.split(";")[0])
        .join("; ");
      lastCookieTimestamp = now;
      return cachedFlipkartCookie;
    }
  } catch {}
  return cachedFlipkartCookie || "";
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/&amp;/gi, "&")
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function extractRawNameValue(candidate: any): string {
  if (!candidate) return "";
  if (typeof candidate === "string") return candidate;
  if (typeof candidate === "object") {
    return (
      extractRawNameValue(candidate.name) ||
      extractRawNameValue(candidate.text) ||
      extractRawNameValue(candidate.value) ||
      extractRawNameValue(candidate.displayName) ||
      ""
    );
  }
  return "";
}

function isMachineCodeAuthor(name: string): boolean {
  const s = name.trim();
  if (!s) return true;
  if (s === "[object Object]" || s === "null" || s === "undefined") return true;
  if (/^ACC[A-Z0-9]{10,}$/i.test(s)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
    return true;
  }
  if (/^[0-9a-f]{12,}$/i.test(s)) return true;
  if (/^[A-Z0-9]{16}:\d+$/i.test(s)) return true;
  if (/^\d{5,}$/.test(s)) return true;
  if (/^(FK|USR|UID|PID|ITM|LST)[A-Z0-9_-]{6,}$/i.test(s)) return true;
  // Single non-spaced code token with >= 10 chars containing both letters & digits/underscores in uppercase
  if (!/\s/.test(s) && s.length >= 10 && /^[A-Z0-9_-]+$/.test(s) && /\d/.test(s)) {
    return true;
  }
  return false;
}

/** Normalizes buyer names from Flipkart/Shopsy objects and prevents machine ID codes leaking into cards/SS. */
export function normalizeBuyerName(...candidates: any[]): string {
  for (const cand of candidates) {
    const raw = extractRawNameValue(cand);
    if (!raw) continue;
    const cleaned = decodeHtmlEntities(raw).replace(/\s+/g, " ").trim();
    if (!cleaned || isMachineCodeAuthor(cleaned)) continue;
    return cleaned;
  }
  return "Flipkart Customer";
}

export function extractReviewsFromObject(
  obj: any,
  fallbackPid: string
): FlipkartReview[] {
  const reviews: FlipkartReview[] = [];
  const seenIds = new Set<string>();

  function walk(curr: any) {
    if (!curr || typeof curr !== "object") return;

    const isExplicitReview = curr.type === "ProductReviewValue";
    const isFallbackReview =
      !curr.type &&
      Boolean(curr.text) &&
      typeof curr.rating !== "undefined" &&
      Boolean(curr.id || curr.reviewId) &&
      Boolean(
        curr.author ||
          curr.reviewerName ||
          curr.authorName ||
          curr.userName ||
          curr.displayName
      ) &&
      (curr.created !== undefined ||
        curr.certifiedBuyer !== undefined ||
        curr.helpfulCount !== undefined ||
        curr.upvote !== undefined);

    if (isExplicitReview || isFallbackReview) {
      const id = String(curr.id || curr.reviewId || Math.random().toString());
      if (!seenIds.has(id)) {
        seenIds.add(id);

        const images: string[] = [];
        if (Array.isArray(curr.images)) {
          curr.images.forEach((img: any) => {
            const rawImgUrl = img?.value?.imageURL || img?.imageURL || "";
            if (rawImgUrl) {
              images.push(
                rawImgUrl
                  .replace(/{@width}/g, "600")
                  .replace(/{@height}/g, "600")
                  .replace(/{@quality}/g, "85")
              );
            }
          });
        }

        let attributes = "";
        if (Array.isArray(curr.productAttributeList)) {
          attributes = curr.productAttributeList
            .map((a: any) => `${a.name}: ${a.value}`)
            .join(" • ");
        }

        let permalink = "";
        if (curr.url) {
          if (curr.url.startsWith("http")) {
            permalink = curr.url
              .replace("www.shopsy.in", "www.flipkart.com")
              .replace("shopsy.in", "flipkart.com");
          } else {
            permalink = `https://www.flipkart.com${
              curr.url.startsWith("/") ? "" : "/"
            }${curr.url}`;
          }
        } else {
          permalink = `https://www.flipkart.com/reviews/${fallbackPid}?reviewId=${id}`;
        }

        const parsedRef = parseFlipkartRef(curr.url || permalink);

        let locationStr = "";
        if (typeof curr.location === "string") {
          locationStr = curr.location;
        } else if (curr.location && typeof curr.location === "object") {
          locationStr = [curr.location.city, curr.location.state]
            .filter(Boolean)
            .join(", ");
        }

        const helpful =
          curr.helpfulCount ?? curr.upvote?.value?.count ?? curr.totalCount ?? 0;
        const dislikes = curr.downvote?.value?.count ?? 0;
        const dateStr = curr.created || "";

        reviews.push({
          id,
          rating: curr.rating || 5,
          title: curr.title || "",
          text: curr.text || "",
          name: normalizeBuyerName(
            curr.author,
            curr.reviewerName,
            curr.authorName,
            curr.userName,
            curr.displayName
          ),
          location: locationStr,
          date: dateStr,
          timestamp: parseFlipkartDateMs(dateStr) || undefined,
          verified: Boolean(
            curr.certifiedBuyer ||
              curr.reviewPropertyMap?.VERIFIED_PURCHASE ||
              curr.verifiedPurchase
          ),
          images,
          helpful: Number(helpful) || 0,
          dislikes: Number(dislikes) || 0,
          attributes,
          permalink,
          ref: parsedRef.ref,
          pid: parsedRef.pid || fallbackPid,
          index: parsedRef.index,
        });
      }
      return;
    }

    if (Array.isArray(curr)) {
      for (let i = 0; i < curr.length; i++) walk(curr[i]);
    } else {
      for (const key of Object.keys(curr)) walk(curr[key]);
    }
  }

  walk(obj);
  return reviews;
}

/**
 * Fetches product metadata, strict variant PIDs, aspect URLs, and fAssured status.
 * Uses Akamai HTML guards and extracts deep reviewCount cleanly.
 */
export async function fetchFlipkartProductMeta(
  pid: string,
  slug: string = "product",
  itm: string = "itm"
): Promise<FlipkartProductMeta | null> {
  if (!pid) return null;

  if (productMetaMemoryCache.has(pid)) {
    const cached = { ...productMetaMemoryCache.get(pid)! };
    if (!cached.title && slug && slug !== "product") {
      cached.title = slug
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    }
    return cached;
  }

  let title = "";
  let imageUrl = "";
  let price: number | undefined;
  let mrp: number | undefined;
  let discount = "";
  let rating = 4.3;
  let totalReviews = 0;
  let totalRatings = 0;
  let fAssured = false;
  let lid = "";
  let variantPids: string[] = [pid];
  let aspectUrls: AspectFilterInfo[] = [];
  let debugError = "";

  let sessionCookie = await getFlipkartSessionCookie();

  const pageUris: string[] = [];
  if (slug && slug !== "product" && itm && itm !== "itm") {
    pageUris.push(`/${slug}/p/${itm}?pid=${pid}`);
  }
  pageUris.push(`/p/p/p?pid=${pid}`);

  for (const pageUri of pageUris) {
    if (imageUrl && price && totalReviews > 0) break;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const res = await fetch("https://www.flipkart.com/api/4/page/fetch", {
        method: "POST",
        headers: {
          ...API_HEADERS,
          "Content-Type": "application/json",
          ...(sessionCookie ? { Cookie: sessionCookie } : {}),
        },
        body: JSON.stringify({ pageUri }),
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timeout);

      const data = res.ok ? await safeParseJson(res) : null;
      if (!data) {
        debugError += `[API4: ${res.status || "non-json"}] `;
        // Refresh cookie once if Akamai returned challenge HTML
        if (res.ok || res.status === 403) {
          sessionCookie = await getFlipkartSessionCookie(true);
        }
        continue;
      }

      const dataStr = JSON.stringify(data);
      const slots = data.RESPONSE?.slots || [];

      const discoveredPids = extractVariantPidsFromSlots(slots, pid);
      if (discoveredPids.length > variantPids.length) {
        variantPids = discoveredPids;
      }
      const discoveredAspects = extractAspectUrlsFromText(dataStr);
      if (discoveredAspects.length > aspectUrls.length) {
        aspectUrls = discoveredAspects;
      }

      if (!lid) {
        const lidM = dataStr.match(/[?&]lid=([A-Z0-9]+)/i);
        if (lidM) lid = lidM[1];
      }
      if (
        dataStr.includes('"fAssured":true') ||
        dataStr.includes('"enableFlipkartAdvantage":true')
      ) {
        fAssured = true;
      }

      // Extract nested reviewCount / totalRatings even when nested in COMPOSED_RATING_REVIEW
      if (!totalReviews) {
        const rcM = dataStr.match(/"reviewCount":(\d+)/);
        if (rcM) totalReviews = parseInt(rcM[1], 10);
      }

      for (const slot of slots) {
        if (!imageUrl && slot.widget?.type === "MULTIMEDIA") {
          const comps = slot.widget.data?.multimediaComponents || [];
          const rawUrl =
            comps[0]?.value?.url ||
            comps[0]?.url ||
            (typeof comps[0]?.value === "string" ? comps[0]?.value : "");
          if (rawUrl) imageUrl = normalizeFlipkartImageUrl(rawUrl, 600);
        }

        if (
          slot.widget?.type === "PRODUCT_PAGE_SUMMARY_V2" ||
          slot.widget?.type === "PRODUCT_PAGE_SUMMARY"
        ) {
          const sData = slot.widget.data;
          if (!title && sData?.titleComponent?.value?.title) {
            title = sData.titleComponent.value.title;
          }
          if (sData?.pricing?.value) {
            const pVal = sData.pricing.value;
            if (!price && pVal.finalPrice?.value) price = pVal.finalPrice.value;
            if (!discount && pVal.totalDiscount) discount = `${pVal.totalDiscount}% off`;
            if (Array.isArray(pVal.prices)) {
              for (const p of pVal.prices) {
                if (p.priceType === "MRP" && p.value) mrp = p.value;
                if (
                  !price &&
                  (p.priceType === "SPECIAL_PRICE" || p.priceType === "FSP") &&
                  !p.strikeOff &&
                  p.value
                ) {
                  price = p.value;
                }
              }
            }
            if (!mrp && price && pVal.discountAmount) {
              mrp = price + pVal.discountAmount;
            }
          }
          if (sData?.rating?.value) {
            const rVal = sData.rating.value;
            if (typeof rVal.average === "number") rating = rVal.average;
            if (!totalReviews && typeof rVal.reviewCount === "number") {
              totalReviews = rVal.reviewCount;
            }
            if (!totalRatings && typeof rVal.count === "number") {
              totalRatings = rVal.count;
            }
          }
        }
      }

      if (!imageUrl) {
        const images = [...dataStr.matchAll(/https?:\/\/[^"'\s\\]*rukminim?[^"'\s\\]+/gi)]
          .map((m) => m[0])
          .filter(
            (img) =>
              !img.includes("/promos/") &&
              !img.includes("fk-logo") &&
              !img.includes("default") &&
              img.includes("/image/")
          );
        if (images.length > 0) {
          imageUrl = normalizeFlipkartImageUrl(images[0], 600);
        }
      }
    } catch (err: any) {
      clearTimeout(timeout);
      debugError += `[API4: ${err?.message || "Err"}] `;
    }
  }

  // Fallback Tier 2: Direct Flipkart HTML page
  if (!imageUrl || !price) {
    const urlsToTry: string[] = [];
    if (slug && slug !== "product" && itm && itm !== "itm") {
      urlsToTry.push(`https://www.flipkart.com/${slug}/p/${itm}?pid=${pid}`);
    }
    urlsToTry.push(`https://www.flipkart.com/p/p/p?pid=${pid}`);

    for (const targetUrl of urlsToTry) {
      if (imageUrl && price) break;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(targetUrl, {
          headers: {
            ...BROWSER_HEADERS,
            ...(sessionCookie ? { Cookie: sessionCookie } : {}),
          },
          signal: controller.signal,
          cache: "no-store",
        });
        clearTimeout(timeout);

        if (res.ok) {
          const text = await res.text();
          const m = text.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});<\/script>/);
          if (m) {
            const str = m[1];
            if (
              str.includes('"fAssured":true') ||
              str.includes('"enableFlipkartAdvantage":true')
            ) {
              fAssured = true;
            }
            if (!totalReviews) {
              const rcM = str.match(/"reviewCount":(\d+)/);
              if (rcM) totalReviews = parseInt(rcM[1], 10);
            }
            if (!imageUrl) {
              const pMatch = str.match(/"productImage":\s*"([^"]+)"/);
              if (pMatch) imageUrl = normalizeFlipkartImageUrl(pMatch[1], 600);
            }
            if (!price) {
              const priceM =
                str.match(/"finalPrice":([0-9]+)/) || str.match(/"price":([0-9]+)/);
              const mrpM = str.match(/"mrp":([0-9]+)/);
              if (priceM) price = parseInt(priceM[1], 10);
              if (mrpM) mrp = parseInt(mrpM[1], 10);
            }
          }
          if (!imageUrl) {
            const ogImg = text.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
            if (ogImg && !ogImg.includes("flipkart-plus") && !ogImg.includes("default")) {
              imageUrl = normalizeFlipkartImageUrl(ogImg, 600);
            }
          }
        }
      } catch (err: any) {
        clearTimeout(timeout);
        debugError += `[FKHTML: ${err?.message || "Err"}] `;
      }
    }
  }

  // Fallback Tier 3: Probe <PID>:1 permalink API (zero Akamai challenge on /api/3/reviews/permalink!)
  if (!imageUrl || !price) {
    const fallbackProbe = await fetchReviewByPermalinkRef(`${pid}:1`);
    if (fallbackProbe.productMeta) {
      if (!imageUrl && fallbackProbe.productMeta.imageUrl) {
        imageUrl = fallbackProbe.productMeta.imageUrl;
      }
      if (!title && fallbackProbe.productMeta.title) {
        title = fallbackProbe.productMeta.title;
      }
      if (!price && fallbackProbe.productMeta.price) {
        price = fallbackProbe.productMeta.price;
      }
      if (!mrp && fallbackProbe.productMeta.mrp) {
        mrp = fallbackProbe.productMeta.mrp;
      }
      if (!fAssured && fallbackProbe.productMeta.fAssured) {
        fAssured = fallbackProbe.productMeta.fAssured;
      }
    }
  }

  // Fallback Tier 4: Shopsy circuit-breaker protected fallback
  if ((!imageUrl || !price) && Date.now() > shopsyDisabledUntil) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const shopsyRes = await fetch(`https://www.shopsy.in/product/p/itm?pid=${pid}`, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
          Accept: "text/html,*/*",
        },
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timeout);
      if (shopsyRes.ok) {
        const shopsyHtml = await shopsyRes.text();
        const nextDataMatch = shopsyHtml.match(
          /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
        );
        if (nextDataMatch) {
          const nextData = JSON.parse(nextDataMatch[1]);
          const pageContext =
            nextData.props?.pageProps?.initialState?.pageData?.RESPONSE?.pageData?.pageContext;
          if (pageContext) {
            if (!imageUrl && pageContext.imageUrl) {
              imageUrl = normalizeFlipkartImageUrl(pageContext.imageUrl, 600);
            }
            if (!title && pageContext.titles?.title) title = pageContext.titles.title;
            if (!price && typeof pageContext.pricing?.finalPrice?.value === "number") {
              price = pageContext.pricing.finalPrice.value;
            }
            if (!mrp && typeof pageContext.pricing?.mrp === "number") {
              mrp = pageContext.pricing.mrp;
            }
            if (!totalReviews && typeof pageContext.rating?.reviewCount === "number") {
              totalReviews = pageContext.rating.reviewCount;
            }
          }
        }
      } else {
        shopsyDisabledUntil = Date.now() + 120_000;
      }
    } catch {
      clearTimeout(timeout);
      shopsyDisabledUntil = Date.now() + 120_000;
    }
  }

  if (price && mrp && mrp > price) {
    discount = `${Math.round(((mrp - price) / mrp) * 100)}% off`;
  }

  if (!title && slug && slug !== "product") {
    title = slug
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }

  const result: FlipkartProductMeta = {
    title: title || "Flipkart Verified Product",
    imageUrl,
    price,
    mrp,
    discount,
    rating,
    totalReviews,
    totalRatings,
    fAssured,
    lid: lid || undefined,
    variantPids,
    aspectUrls,
    debugError: debugError || undefined,
  };

  if (imageUrl && price) {
    if (productMetaMemoryCache.size > 200) productMetaMemoryCache.clear();
    productMetaMemoryCache.set(pid, result);
  }

  return result;
}

export async function fetchFlipkartReviewPage(
  pid: string,
  slug: string,
  itm: string,
  page: number,
  sortOrder: string = "MOST_HELPFUL",
  certifiedBuyer: boolean = false,
  aspectPath?: string
): Promise<{
  reviews: FlipkartReview[];
  totalReviews?: number;
  productTitle?: string;
  variantPids?: string[];
  aspectUrls?: AspectFilterInfo[];
  rateLimited?: boolean;
}> {
  const cbParam = certifiedBuyer ? "&certifiedBuyer=true" : "";
  const fkUrl = aspectPath
    ? `https://www.flipkart.com${aspectPath}${
        aspectPath.includes("?") ? "&" : "?"
      }sortOrder=${sortOrder}&page=${page}`
    : `https://www.flipkart.com/${slug}/product-reviews/${itm}?pid=${pid}&sortOrder=${sortOrder}${cbParam}&page=${page}`;

  try {
    const sessionCookie = await getFlipkartSessionCookie();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(fkUrl, {
      headers: {
        ...BROWSER_HEADERS,
        ...(sessionCookie ? { Cookie: sessionCookie } : {}),
      },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timeout);

    if (res.status === 429 || res.status === 403) {
      return { reviews: [], rateLimited: true };
    }

    if (res.ok) {
      const html = await res.text();
      if (html.includes("window.__INITIAL_STATE__") && !html.includes("E002")) {
        const match = html.match(
          /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});<\/script>/
        );
        if (match) {
          const stateStr = match[1];
          const state = JSON.parse(stateStr);
          const reviews = extractReviewsFromObject(state, pid);

          let productTitle: string | undefined;
          const titleMatch = html.match(/<title>([^:]+)\s+Reviews:/i);
          if (titleMatch && titleMatch[1].trim().toLowerCase() !== "product") {
            productTitle = titleMatch[1].trim();
          }

          let totalReviews: number | undefined;
          try {
            const slots = state.multiWidgetState?.widgetsData?.slots || {};
            const slot2 = slots["2"]?.slotData?.widget?.data?.rating?.value;
            if (slot2?.reviewCount) totalReviews = slot2.reviewCount;
          } catch {}

          const variantPids =
            page === 1
              ? extractVariantPidsFromReviewState(state, pid, reviews)
              : undefined;
          const aspectUrls =
            page === 1 && !aspectPath ? extractAspectUrlsFromText(stateStr) : undefined;

          return { reviews, totalReviews, productTitle, variantPids, aspectUrls };
        }
      }
    }
  } catch {}

  if (!aspectPath && Date.now() > shopsyDisabledUntil) {
    try {
      const shopsyUrl = `https://www.shopsy.in/product/product-reviews/itm?pid=${pid}&sortOrder=${sortOrder}${cbParam}&page=${page}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(shopsyUrl, {
        headers: BROWSER_HEADERS,
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timeout);

      if (res.ok) {
        const html = await res.text();
        const match = html.match(
          /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
        );
        if (match) {
          const nextData = JSON.parse(match[1]);
          const reviews = extractReviewsFromObject(nextData, pid);
          if (reviews.length > 0) {
            let totalReviews: number | undefined;
            let productTitle: string | undefined;
            try {
              const slots =
                nextData.props?.pageProps?.initialState?.pageData?.RESPONSE?.slots || [];
              for (const slot of slots) {
                if (slot?.widget?.type === "RATING") {
                  totalReviews = slot.widget.data?.rating?.value?.reviewCount;
                  break;
                }
              }
            } catch {}
            const titleMatch = html.match(/<title>([^:]+)\s+Reviews:/i);
            if (titleMatch && titleMatch[1].trim().toLowerCase() !== "product") {
              productTitle = titleMatch[1].trim();
            }
            return { reviews, totalReviews, productTitle };
          }
        }
      } else {
        shopsyDisabledUntil = Date.now() + 120_000;
      }
    } catch {
      shopsyDisabledUntil = Date.now() + 120_000;
    }
  }

  return { reviews: [] };
}

/**
 * Direct <PID>:<N> JSON Prober via /api/3/reviews/permalink (~150ms JSON, safe against Akamai HTML traps).
 */
export async function fetchReviewByPermalinkRef(
  ref: string
): Promise<PermalinkProbeResult> {
  const cleanRef = ref.trim().toUpperCase();
  const [pidPart, idxPart] = cleanRef.split(":");
  const indexNum = idxPart ? parseInt(idxPart, 10) : undefined;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch(
      `https://www.flipkart.com/api/3/reviews/permalink?reviewId=${encodeURIComponent(
        cleanRef
      )}`,
      {
        headers: API_HEADERS,
        signal: controller.signal,
        cache: "no-store",
      }
    );
    clearTimeout(timeout);

    if (res.status === 429 || res.status === 403) {
      return { status: "ratelimited" };
    }
    if (!res.ok) {
      return { status: "missing" };
    }

    const data = await safeParseJson(res);
    const ri = data?.RESPONSE?.reviewInfo;
    if (!ri || !ri.reviewId) {
      return { status: "missing" };
    }

    const images: string[] = [];
    if (Array.isArray(data?.RESPONSE?.reviewImages)) {
      for (const imgObj of data.RESPONSE.reviewImages) {
        const rawUrl = imgObj?.value?.imageURL || "";
        if (rawUrl) {
          images.push(
            rawUrl
              .replace(/{@width}/g, "600")
              .replace(/{@height}/g, "600")
              .replace(/{@quality}/g, "85")
          );
        }
      }
    }

    const yesCount = Number(ri.yesCount || 0);
    const yesNoCount = Number(ri.yesNoCount || yesCount);
    const dislikes = Math.max(0, yesNoCount - yesCount);
    const timestamp = typeof ri.date === "number" ? ri.date : undefined;
    const dateStr = formatEpochToFlipkartDate(timestamp) || "Verified";
    const actualPid = (ri.propertyId || pidPart || "").toUpperCase();
    const permalink = `https://www.flipkart.com/reviews/${cleanRef}?reviewId=${ri.reviewId}`;

    const review: FlipkartReview = {
      id: String(ri.reviewId),
      rating: ri.rating || 5,
      title: ri.title || "",
      text: ri.reviewText || "",
      name: normalizeBuyerName(
        ri.author,
        ri.authorName,
        ri.reviewerName,
        ri.userName,
        ri.displayName
      ),
      location: "",
      date: dateStr,
      timestamp,
      verified: Boolean(ri.certifiedBuyer),
      images,
      helpful: yesCount,
      dislikes,
      attributes: "",
      permalink,
      ref: cleanRef,
      pid: actualPid,
      index: Number.isFinite(indexNum) ? indexNum : undefined,
    };

    let productMeta: Partial<FlipkartProductMeta> | undefined;
    const summaryEntry =
      data?.RESPONSE?.productSummary?.[actualPid] ||
      (data?.RESPONSE?.productSummary
        ? Object.values(data.RESPONSE.productSummary)[0]
        : null);
    const pVal = (summaryEntry as any)?.value;
    if (pVal) {
      const priceVal = pVal.pricing?.finalPrice?.value;
      const mrpVal = pVal.pricing?.mrp?.value;
      const disc = pVal.pricing?.totalDiscount
        ? `${pVal.pricing.totalDiscount}% off`
        : "";
      const rawMediaUrl =
        pVal.media?.url || pVal.media?.images?.[0]?.url || "";
      productMeta = {
        title: pVal.titles?.title || pVal.titles?.newTitle || "",
        imageUrl: rawMediaUrl ? normalizeFlipkartImageUrl(rawMediaUrl, 600) : "",
        price: typeof priceVal === "number" ? priceVal : undefined,
        mrp: typeof mrpVal === "number" ? mrpVal : undefined,
        discount: disc,
        fAssured: Boolean(pVal.flags?.enableFlipkartAdvantage),
      };
    }

    return { status: "found", review, productMeta };
  } catch {
    clearTimeout(timeout);
    return { status: "error" };
  }
}
