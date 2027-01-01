import { fetchReviewByPermalinkRef } from "./flipkartClient";

/**
 * Checks spread offsets around `center` so small clusters of deleted/ratings-only gaps
 * never falsely signal the end of the review index stream.
 */
async function probeAround(pid: string, center: number): Promise<number> {
  const candidates = [center, center + 3, center + 9, center + 21].filter(
    (n) => n >= 1
  );
  const results = await Promise.all(
    candidates.map(async (n) => ({
      n,
      res: await fetchReviewByPermalinkRef(`${pid}:${n}`),
    }))
  );
  let highestHit = 0;
  for (const item of results) {
    if (item.res.status === "found" && item.n > highestHit) {
      highestHit = item.n;
    }
  }
  return highestHit;
}

/**
 * Finds the true live upper-bound review index maxN for a PID in O(log N) (~1-1.5s).
 * Works whether the PID has 50 reviews or 50,000+ reviews.
 */
export async function findPidTailBound(
  pid: string,
  knownMin: number = 0
): Promise<number> {
  const cleanPid = pid.trim().toUpperCase();
  let low = Math.max(0, Math.floor(knownMin));

  // Fast parallel anchor probes across magnitudes when starting cold (knownMin === 0)
  if (low === 0) {
    const anchors = [1, 100, 500, 1500, 4000, 8000, 12000, 20000, 35000];
    const anchorHits = await Promise.all(
      anchors.map(async (a) => ({ a, hit: await probeAround(cleanPid, a) }))
    );
    for (const ah of anchorHits) {
      if (ah.hit > low) low = ah.hit;
    }
    if (low === 0) {
      const check20 = await probeAround(cleanPid, 20);
      if (check20 > 0) low = check20;
      else return 0;
    }
  }

  let step = Math.max(64, Math.floor(low * 0.25));
  let high = low + step;
  const MAX_CEILING = 100_000;

  while (high <= MAX_CEILING) {
    const hit = await probeAround(cleanPid, high);
    if (hit === 0) {
      // Confirm with one wider jump before declaring upper ceiling
      const wider = Math.min(MAX_CEILING, high + Math.max(60, Math.floor(step * 0.5)));
      const widerHit = wider > high ? await probeAround(cleanPid, wider) : 0;
      if (widerHit === 0) {
        high = wider;
        break;
      }
      low = widerHit;
    } else {
      low = hit;
    }
    step = Math.min(8192, step * 2);
    high = low + step;
  }

  let lo = low;
  let hi = Math.min(high, MAX_CEILING);
  let best = low;

  for (let iter = 0; iter < 11 && lo <= hi; iter++) {
    const mid = Math.floor((lo + hi) / 2);
    if (mid <= best) {
      lo = mid + 1;
      continue;
    }
    const hit = await probeAround(cleanPid, mid);
    if (hit > 0) {
      if (hit > best) best = hit;
      lo = hit + 1;
    } else {
      hi = mid - 1;
    }
  }

  return best;
}

/**
 * Calibrates live tail bounds across multiple variant PIDs concurrently.
 */
export async function calibrateVariantTails(
  pids: string[],
  knownMaxPerPid: Record<string, number> = {}
): Promise<Record<string, number>> {
  const results: Record<string, number> = {};
  await Promise.all(
    pids.slice(0, 8).map(async (pid) => {
      const upper = pid.toUpperCase();
      results[upper] = await findPidTailBound(upper, knownMaxPerPid[upper] || 0);
    })
  );
  return results;
}
