import type { FlipkartUrlInfo } from "./types";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/**
 * Extracts a clean URL even if user pasted a full WhatsApp/Telegram message with surrounding promo text.
 */
export function extractUrlFromText(rawInput: string): string {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return "";

  const urlMatch = trimmed.match(/https?:\/\/[^\s<>"'`]+/i);
  if (urlMatch) {
    let extracted = urlMatch[0].replace(/[),.;!?]+$/, "");
    // Unwrap Flipkart dl.flipkart.com/dlhttp://... double-wrapped links
    const embeddedIdx = extracted.indexOf("http", 10);
    if (extracted.includes("dl.flipkart.com/dlhttp") && embeddedIdx > 0) {
      extracted = extracted.slice(embeddedIdx);
    }
    return extracted;
  }

  return trimmed;
}

/**
 * Parses a canonical <PID>:<N> review reference from either a permalink URL or bare string.
 */
export function parseFlipkartRef(urlOrRef?: string): {
  ref?: string;
  pid?: string;
  index?: number;
} {
  if (!urlOrRef) return {};
  const m = urlOrRef.match(/(?:\/reviews\/|^)([A-Z0-9]{16}):(\d+)/i);
  if (!m) return {};
  const pid = m[1].toUpperCase();
  const index = parseInt(m[2], 10);
  if (!Number.isFinite(index)) return { pid };
  return { ref: `${pid}:${index}`, pid, index };
}

/**
 * Parses Flipkart human date strings ("Today", "5 days ago", "24 Dec, 2026", "Oct, 2024") to epoch ms.
 */
export function parseFlipkartDateMs(dateStr?: string, timestamp?: number): number {
  if (typeof timestamp === "number" && timestamp > 0) return timestamp;
  if (!dateStr || typeof dateStr !== "string") return 0;
  const s = dateStr.trim().toLowerCase();

  if (
    s.includes("today") ||
    s.includes("just now") ||
    s.includes("hour") ||
    s.includes("minute")
  ) {
    return Date.now();
  }
  if (s.includes("yesterday")) {
    return Date.now() - 24 * 60 * 60 * 1000;
  }
  const daysMatch = s.match(/(\d+)\s*days?\s*ago/);
  if (daysMatch) {
    return Date.now() - parseInt(daysMatch[1], 10) * 24 * 60 * 60 * 1000;
  }
  const monthsMatch = s.match(/(\d+)\s*months?\s*ago/);
  if (monthsMatch) {
    return Date.now() - parseInt(monthsMatch[1], 10) * 30 * 24 * 60 * 60 * 1000;
  }
  const yearsMatch = s.match(/(\d+)\s*years?\s*ago/);
  if (yearsMatch) {
    return Date.now() - parseInt(yearsMatch[1], 10) * 365 * 24 * 60 * 60 * 1000;
  }

  const clean = s.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  const parsed = Date.parse(clean);
  if (!isNaN(parsed)) return parsed;

  const myMatch = clean.match(/^([a-z]+)\s+(\d{4})$/);
  if (myMatch) {
    const p = Date.parse(`01 ${myMatch[1]} ${myMatch[2]}`);
    if (!isNaN(p)) return p;
  }

  const dmMatch = clean.match(/^(\d{1,2})\s+([a-z]+)$/);
  if (dmMatch) {
    const p = Date.parse(`${dmMatch[1]} ${dmMatch[2]} ${new Date().getFullYear()}`);
    if (!isNaN(p)) return p;
  }

  return 0;
}

export function formatEpochToFlipkartDate(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return "";
  try {
    const d = new Date(ms);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  } catch {
    return "";
  }
}

export function normalizeFlipkartImageUrl(raw: string, size: number = 600): string {
  if (!raw) return "";
  let out = raw
    .replace(/\\u002f/gi, "/")
    .replace(/\{@width\}/g, String(size))
    .replace(/\{@height\}/g, String(size))
    .replace(/\{@quality\}/g, "85")
    .replace(/^http:\/\//i, "https://")
    .trim();

  // Upscale small thumbnails cleanly while keeping original CDN subdomain
  out = out.replace(/\/image\/\d+\/\d+\//, `/image/${size}/${size}/`);
  return out;
}

export async function resolveFlipkartUrl(rawInput: string): Promise<FlipkartUrlInfo | null> {
  let cleanUrl = extractUrlFromText(rawInput);
  if (!cleanUrl) return null;

  // Auto-fix common OCR/typing mistake M0B -> MOB
  cleanUrl = cleanUrl.replace(/([?&]pid=)M0B/i, "$1MOB");

  let resolvedUrl = cleanUrl;

  if (
    cleanUrl.includes("dl.flipkart.com") ||
    cleanUrl.includes("fkrt.it") ||
    cleanUrl.includes("fkrt.cc") ||
    cleanUrl.includes("bit.ly")
  ) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(cleanUrl, {
        method: "GET",
        redirect: "follow",
        headers: { "User-Agent": DESKTOP_UA },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.url) {
        resolvedUrl = res.url;
      }
    } catch {}
  }

  let pid = "";
  const pidMatch = resolvedUrl.match(/[?&]pid=([A-Z0-9]{16})/i);
  if (pidMatch) pid = pidMatch[1].toUpperCase();

  const directRefInfo = parseFlipkartRef(resolvedUrl);
  if (!pid && directRefInfo.pid) {
    pid = directRefInfo.pid;
  }

  if (!pid) {
    const reviewPathMatch = resolvedUrl.match(/\/reviews\/([A-Z0-9]{16})/i);
    if (reviewPathMatch) pid = reviewPathMatch[1].toUpperCase();
  }

  if (!pid) {
    const genericPidMatch = resolvedUrl.match(/[?&]pid=([^&]+)/i);
    if (genericPidMatch) {
      pid = decodeURIComponent(genericPidMatch[1]).trim().toUpperCase();
    }
  }

  let lid: string | undefined;
  const lidMatch = resolvedUrl.match(/[?&]lid=([^&]+)/i);
  if (lidMatch) lid = decodeURIComponent(lidMatch[1]).trim();

  // Clean /p/itm URL without ?pid= -> fetch once to recover PID
  if (!pid && (resolvedUrl.includes("/p/") || resolvedUrl.includes("flipkart.com"))) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(resolvedUrl, {
        headers: {
          "User-Agent": DESKTOP_UA,
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "Accept-Language": "en-IN,en;q=0.9",
        },
        signal: controller.signal,
        redirect: "follow",
      });
      clearTimeout(timeout);
      if (res.ok) {
        const text = await res.text();
        const m =
          text.match(/[?&]pid=([A-Z0-9]{16})/i) ||
          text.match(/"productId":"([A-Z0-9]{16})"/i) ||
          text.match(/pid=([A-Z0-9]{16})/i);
        if (m) pid = m[1].toUpperCase();
      }
    } catch {}
  }

  let slug = "product";
  let itm = "itm";
  try {
    const parsed = new URL(resolvedUrl);
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length > 0 && !parts[0].startsWith("itm") && parts[0] !== "reviews") {
      slug = parts[0];
    }
    for (const part of parts) {
      if (part.startsWith("itm")) {
        itm = part;
        break;
      }
    }
  } catch {}

  if (!pid) return null;

  return {
    rawUrl: rawInput,
    resolvedUrl,
    pid,
    slug,
    itm,
    lid,
    directRef: directRefInfo.ref,
  };
}
