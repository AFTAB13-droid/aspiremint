import { getCache, setCache } from "@/lib/redis";
import type { FlipkartProductMeta, FlipkartReview } from "./types";

export interface CachedReviewSnapshot {
  pid: string;
  variantPids: string[];
  totalReviews: number;
  product: FlipkartProductMeta;
  reviews: FlipkartReview[];
  cachedAt: number;
  isGuestPartial?: boolean;
}

const SNAPSHOT_PREFIX = "rf_v3_snap:";

export async function getCachedReviewSnapshot(
  pid: string
): Promise<CachedReviewSnapshot | null> {
  if (!pid) return null;
  try {
    return await getCache<CachedReviewSnapshot>(`${SNAPSHOT_PREFIX}${pid.toUpperCase()}`);
  } catch {
    return null;
  }
}

export async function setCachedReviewSnapshot(
  pid: string,
  snapshot: CachedReviewSnapshot,
  ttlSeconds: number = 3600
): Promise<void> {
  if (!pid || !snapshot?.reviews?.length) return;
  try {
    await setCache(`${SNAPSHOT_PREFIX}${pid.toUpperCase()}`, snapshot, ttlSeconds);
  } catch {}
}
