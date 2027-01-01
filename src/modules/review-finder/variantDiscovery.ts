import type { AspectFilterInfo, FlipkartReview } from "./types";

const VARIANT_WIDGET_TYPES = new Set([
  "COMPOSED_SWATCH",
  "SWATCH",
  "COMPOSED_RATING_REVIEW",
  "PRODUCT_PAGE_SUMMARY_V2",
  "PRODUCT_PAGE_SUMMARY",
]);

/**
 * Extracts strictly true sibling variant PIDs from Flipkart widget slots.
 * Never scans global page JSON (which leaks chargers, cases, powerbanks, and service plans).
 */
export function extractVariantPidsFromSlots(
  slots: any[],
  primaryPid: string
): string[] {
  const pids = new Set<string>();
  const normalizedPrimary = primaryPid.toUpperCase();
  if (normalizedPrimary) pids.add(normalizedPrimary);

  // Prefix family guard (e.g., MOB for phones, ACC for headphones/accessories)
  const primaryPrefix = normalizedPrimary.slice(0, 3);

  for (const slot of slots || []) {
    const wType = slot?.widget?.type;
    if (!wType || !VARIANT_WIDGET_TYPES.has(wType)) continue;

    const str = JSON.stringify(slot);
    for (const m of str.matchAll(/[?&]pid=([A-Z0-9]{16})/gi)) {
      const candidate = m[1].toUpperCase();
      if (
        !candidate.startsWith("ITM") &&
        !candidate.startsWith("LST") &&
        (!primaryPrefix || candidate.startsWith(primaryPrefix))
      ) {
        pids.add(candidate);
      }
    }

    // Swatch widgets also encode productId inside swatch entries
    if (wType === "COMPOSED_SWATCH" || wType === "SWATCH") {
      for (const m of str.matchAll(/"productId"\s*:\s*"([A-Z0-9]{16})"/gi)) {
        const candidate = m[1].toUpperCase();
        if (
          !candidate.startsWith("ITM") &&
          !candidate.startsWith("LST") &&
          (!primaryPrefix || candidate.startsWith(primaryPrefix))
        ) {
          pids.add(candidate);
        }
      }
    }
  }

  return Array.from(pids).slice(0, 14);
}

/**
 * Extracts true variant PIDs from review HTML __INITIAL_STATE__ (only from review refs and rating/swatch widgets).
 */
export function extractVariantPidsFromReviewState(
  state: any,
  primaryPid: string,
  reviews: FlipkartReview[] = []
): string[] {
  const pids = new Set<string>();
  const normalizedPrimary = primaryPid.toUpperCase();
  const primaryPrefix = normalizedPrimary.slice(0, 3);
  if (normalizedPrimary) pids.add(normalizedPrimary);

  // 1. Any PID appearing in actual review <PID>:<N> refs is 100% a true review-sharing variant
  for (const r of reviews) {
    if (r.pid && /^[A-Z0-9]{16}$/.test(r.pid)) {
      pids.add(r.pid.toUpperCase());
    }
  }

  // 2. Inspect product/review widgets only
  const slotsObj = state?.multiWidgetState?.widgetsData?.slots || {};
  const slotsArr = Array.isArray(slotsObj) ? slotsObj : Object.values(slotsObj);
  for (const slot of slotsArr as any[]) {
    const sData = slot?.slotData || slot;
    const wType = sData?.widget?.type;
    if (wType && VARIANT_WIDGET_TYPES.has(wType)) {
      const str = JSON.stringify(sData);
      for (const m of str.matchAll(/[?&]pid=([A-Z0-9]{16})/gi)) {
        const candidate = m[1].toUpperCase();
        if (!primaryPrefix || candidate.startsWith(primaryPrefix)) {
          pids.add(candidate);
        }
      }
    }
  }

  return Array.from(pids).slice(0, 14);
}

/**
 * Extracts dynamic aspect filter URLs (aid=...) from COMPOSED_RATING_REVIEW or page state.
 */
export function extractAspectUrlsFromText(jsonText: string): AspectFilterInfo[] {
  const seenAid = new Set<string>();
  const list: AspectFilterInfo[] = [];
  const matches = jsonText.matchAll(/"(\/[^"]*\/product-reviews\/[^"]*aid=[^"]+)"/gi);

  for (const m of matches) {
    const rawPath = m[1].replace(/\\u0026/gi, "&").replace(/\\u002f/gi, "/");
    try {
      const parsed = new URL(`https://www.flipkart.com${rawPath}`);
      const aid = parsed.searchParams.get("aid") || "";
      const an = parsed.searchParams.get("an") || "";
      if (!aid || aid === "overall" || seenAid.has(aid)) continue;
      seenAid.add(aid);
      list.push({
        aid,
        name: an || aid,
        url: `${parsed.pathname}${parsed.search}`,
      });
    } catch {}
  }

  return list.slice(0, 10);
}
