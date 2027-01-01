"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Radar,
  RefreshCw,
  Clock,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
  Crosshair,
  Lock,
  LogIn,
  UserPlus,
} from "lucide-react";
import type { FlipkartReview, TimelineBucket } from "@/modules/review-finder/types";
import { parseFlipkartDateMs } from "@/modules/review-finder/urlParser";

interface DeepScanPanelProps {
  sectionRef: React.RefObject<HTMLDivElement>;
  isGuest: boolean;
  primaryPid: string;
  variantPids: string[];
  reviews: FlipkartReview[];
  knownRefCount: number;
  tailBounds: Record<string, number>;
  isCalibrating: boolean;
  isDeepScanning: boolean;
  deepScanProgress: {
    probed: number;
    totalProbes: number;
    foundCount: number;
    currentRef?: string;
    durationMs?: number;
  } | null;
  onCalibrateTails: () => void;
  onStartDeepScan: (options: {
    pids: string[];
    startIndex?: number;
    endIndex?: number;
    direction?: "asc" | "desc";
    pidRanges?: Record<string, { start: number; end: number }>;
    autoStop?: boolean;
    label?: string;
  }) => void;
  onStopDeepScan: () => void;
}

export function DeepScanPanel({
  sectionRef,
  isGuest,
  primaryPid,
  variantPids,
  reviews,
  knownRefCount,
  tailBounds,
  isCalibrating,
  isDeepScanning,
  deepScanProgress,
  onCalibrateTails,
  onStartDeepScan,
  onStopDeepScan,
}: DeepScanPanelProps) {
  const [deepTargetPid, setDeepTargetPid] = useState<string>("ALL");
  const [selectedRangeKey, setSelectedRangeKey] = useState<string>("latest_1000");
  const [customStartIdx, setCustomStartIdx] = useState<string>("1");
  const [customEndIdx, setCustomEndIdx] = useState<string>("1000");
  const [customDirection, setCustomDirection] = useState<"desc" | "asc">("desc");
  const [showCustomRange, setShowCustomRange] = useState(false);
  const [autoStopTail, setAutoStopTail] = useState(true);

  const activePids = useMemo(() => {
    if (deepTargetPid !== "ALL") return [deepTargetPid];
    if (variantPids.length > 0) return variantPids;
    return primaryPid ? [primaryPid] : [];
  }, [deepTargetPid, variantPids, primaryPid]);

  // Compute observed or calibrated max index per PID (supports 10,000+ or 50,000+ indices cleanly)
  const effectiveMaxPerPid = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of activePids) {
      map[p] = tailBounds[p] || 0;
    }
    for (const r of reviews) {
      if (r.pid && typeof r.index === "number" && r.index > (map[r.pid] || 0)) {
        map[r.pid] = r.index;
      }
    }
    return map;
  }, [activePids, tailBounds, reviews]);

  const globalHighestTail = useMemo(() => {
    const vals = Object.values(effectiveMaxPerPid);
    return vals.length > 0 ? Math.max(...vals, 1000) : 1000;
  }, [effectiveMaxPerPid]);

  // Dynamic ranges: includes "Latest 1,000 per PID (near live tail)" + 1,000-index chunks up to calibrated max
  const rangeOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string; chunkIdx?: number }> = [
      {
        key: "latest_1000",
        label: `Latest 500 per PID (near live tail, up to ${globalHighestTail.toLocaleString()})`,
      },
    ];
    const maxChunks = Math.max(5, Math.min(25, Math.ceil(globalHighestTail / 1000) + 1));
    for (let c = 1; c <= maxChunks; c++) {
      const s = (c - 1) * 1000 + 1;
      const e = c * 1000;
      opts.push({
        key: `chunk_${c}`,
        label: `${c} — index ${s.toLocaleString()}–${e.toLocaleString()}`,
        chunkIdx: c,
      });
    }
    return opts;
  }, [globalHighestTail]);

  // Smart Timeline buckets anchored from calibrated/observed tail (never misses 10,000+ tails)
  const timelineBuckets = useMemo<TimelineBucket[]>(() => {
    if (activePids.length === 0 || reviews.length === 0) return [];
    const now = Date.now();
    const defs = [
      { key: "d1_5", label: "Last 1–5 days", minDays: 0, maxDays: 5 },
      { key: "d6_10", label: "6–10 days ago", minDays: 6, maxDays: 10 },
      { key: "d11_15", label: "11–15 days ago", minDays: 11, maxDays: 15 },
      { key: "d16_30", label: "16–30 days ago", minDays: 16, maxDays: 30 },
    ];

    const buckets: TimelineBucket[] = [];
    for (const def of defs) {
      const pidRanges: Record<string, { start: number; end: number }> = {};
      let globalMin = Infinity;
      let globalMax = 0;

      for (const p of activePids) {
        const pidReviews = reviews
          .filter((r) => r.pid === p && typeof r.index === "number" && r.index > 0)
          .map((r) => ({
            index: r.index!,
            ts: parseFlipkartDateMs(r.date, r.timestamp),
          }))
          .filter((x) => x.ts > 0);

        const maxTail = effectiveMaxPerPid[p] || 200;
        const matching = pidReviews.filter((x) => {
          const daysAgo = (now - x.ts) / (24 * 60 * 60 * 1000);
          return daysAgo >= def.minDays - 1 && daysAgo <= def.maxDays + 1;
        });

        let start = 1;
        let end = maxTail;

        if (matching.length > 0) {
          const minIdx = Math.min(...matching.map((m) => m.index));
          const maxIdx = Math.max(...matching.map((m) => m.index));
          start = Math.max(1, minIdx - 25);
          end = Math.min(maxIdx + 35, Math.max(maxTail + 35, maxIdx + 35));
          // Cap per-PID span from top (newest end) if sparse outliers stretch span
          if (end - start > 600) {
            start = Math.max(1, end - 500);
          }
        } else if (pidReviews.length > 0) {
          const targetStartTs = now - def.maxDays * 24 * 60 * 60 * 1000;
          const targetEndTs = now - def.minDays * 24 * 60 * 60 * 1000;
          const older = pidReviews.filter((x) => x.ts <= targetStartTs);
          const newer = pidReviews.filter((x) => x.ts >= targetEndTs);
          const lo = older.length > 0 ? Math.max(...older.map((x) => x.index)) : Math.max(1, maxTail - 200);
          const hi = newer.length > 0 ? Math.min(...newer.map((x) => x.index)) : maxTail + 20;
          const anchorEnd = Math.max(lo, hi);
          const anchorStart = Math.max(1, Math.min(lo, hi) - 20);
          end = anchorEnd + 25;
          start = end - anchorStart > 400 ? Math.max(1, end - 350) : anchorStart;
        } else {
          // No reviews seen yet for this PID -> probe top 200 near its calibrated tail
          end = maxTail + 20;
          start = Math.max(1, end - 200);
        }

        pidRanges[p] = { start, end };
        if (start < globalMin) globalMin = start;
        if (end > globalMax) globalMax = end;
      }

      if (Object.keys(pidRanges).length > 0) {
        const totalSpan = Object.values(pidRanges).reduce(
          (acc, r) => acc + Math.max(0, r.end - r.start + 1),
          0
        );
        buckets.push({
          ...def,
          pidRanges,
          totalSpan,
          displayRange: `${(globalMin === Infinity ? 1 : globalMin).toLocaleString()}–${globalMax.toLocaleString()}`,
        });
      }
    }
    return buckets;
  }, [activePids, reviews, effectiveMaxPerPid]);

  const handleRunRangeScan = () => {
    if (selectedRangeKey === "latest_1000") {
      const pidRanges: Record<string, { start: number; end: number }> = {};
      for (const p of activePids) {
        const maxN = Math.max(effectiveMaxPerPid[p] || 200, 1);
        const end = maxN + 40;
        const start = Math.max(1, end - 500);
        pidRanges[p] = { start, end };
      }
      onStartDeepScan({
        pids: activePids,
        pidRanges,
        direction: "desc",
        autoStop: false,
        label: "Latest 500 per PID (top-down)",
      });
      return;
    }

    const chunkNum = parseInt(selectedRangeKey.replace("chunk_", ""), 10) || 1;
    const s = (chunkNum - 1) * 1000 + 1;
    const e = chunkNum * 1000;
    onStartDeepScan({
      pids: activePids,
      startIndex: s,
      endIndex: e,
      direction: "asc",
      autoStop: autoStopTail,
      label: `Index ${s.toLocaleString()}–${e.toLocaleString()}`,
    });
  };

  if (isGuest) {
    return (
      <div
        ref={sectionRef}
        className="w-full p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0E1526] border border-amber-500/30 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-500" />
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-500">
              Hard Scan · Members Only
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">
            Unlock Hidden Reviews &amp; Full 1,200+ Scan
          </h3>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 max-w-2xl">
            Want more than 150 reviews, date-range Hard Scan, or hidden tail permalink recovery? Please log in or register a free AspireMint account.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/login"
            className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 hover:opacity-90 transition-all"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Login</span>
          </Link>
          <Link
            href="/signup"
            className="h-10 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 hover:opacity-95 shadow-md shadow-amber-500/20 transition-all"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Register Free</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={sectionRef}
      className="w-full p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0E1526] border border-amber-500/30 shadow-sm space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-amber-500" />
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-500">
              Hard Scan Engine
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight mt-0.5">
            Hidden Reviews &amp; Permalink Recovery
          </h3>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
            Probes &lt;PID&gt;:&lt;N&gt; JSON endpoints across{" "}
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {activePids.length} verified variant PID(s)
            </span>
            , skipping{" "}
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {knownRefCount}
            </span>{" "}
            already-loaded refs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isCalibrating || isDeepScanning}
            onClick={onCalibrateTails}
            title="Find exact live max review index per variant PID in <0.5s"
            className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#111827] hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Crosshair className={`w-3.5 h-3.5 text-blue-500 ${isCalibrating ? "animate-spin" : ""}`} />
            <span>{isCalibrating ? "Calibrating..." : "Calibrate Tails"}</span>
          </button>

          {variantPids.length > 1 && (
            <select
              aria-label="Target PID"
              value={deepTargetPid}
              onChange={(e) => setDeepTargetPid(e.target.value)}
              className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200 outline-none"
            >
              <option value="ALL">All {variantPids.length} PIDs</option>
              {variantPids.map((p) => (
                <option key={p} value={p}>
                  {p} {effectiveMaxPerPid[p] ? `(max ~${effectiveMaxPerPid[p]})` : ""}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Deep scan range"
            value={selectedRangeKey}
            onChange={(e) => setSelectedRangeKey(e.target.value)}
            className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 outline-none max-w-[260px]"
          >
            {rangeOptions.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>

          {isDeepScanning ? (
            <button
              type="button"
              onClick={onStopDeepScan}
              className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-rose-600/20 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Stop Deep Scan</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRunRangeScan}
              className="h-10 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
            >
              <Radar className="w-3.5 h-3.5" />
              <span>Find Hidden Reviews</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Calibrated Tail Bounds Pills */}
      {Object.keys(tailBounds).length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mr-1">
            Calibrated Live Tails:
          </span>
          {Object.entries(tailBounds).map(([p, maxN]) => (
            <span
              key={p}
              className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono font-bold border border-emerald-500/20"
            >
              {p}: 1–{maxN.toLocaleString()}
            </span>
          ))}
        </div>
      )}

      {/* Smart Timeline Quick Scan */}
      {timelineBuckets.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
            <Clock className="w-3.5 h-3.5 text-blue-500" />
            <span>Scan by Timeline — Tail-Aware</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {timelineBuckets.map((b) => (
              <button
                key={b.key}
                type="button"
                disabled={isDeepScanning}
                onClick={() =>
                  onStartDeepScan({
                    pids: activePids,
                    pidRanges: b.pidRanges,
                    direction: "desc",
                    autoStop: false,
                    label: `${b.label} (${b.displayRange})`,
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#111827] hover:bg-blue-50 dark:hover:bg-blue-950/30 border border-slate-200 dark:border-slate-700/80 hover:border-blue-500/40 text-xs font-bold text-slate-800 dark:text-slate-200 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                <span>{b.label}</span>
                <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                  ({b.displayRange})
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Custom Index Range */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
        <button
          type="button"
          onClick={() => setShowCustomRange((p) => !p)}
          className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
          <span>Custom Index Range (Supports 1–50,000+)</span>
          {showCustomRange ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {showCustomRange && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[9px] font-black uppercase text-slate-400 mb-1">
                Start N
              </label>
              <input
                type="number"
                min={1}
                value={customStartIdx}
                onChange={(e) => setCustomStartIdx(e.target.value)}
                className="w-28 h-10 px-3 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[9px] font-black uppercase text-slate-400 mb-1">
                End N
              </label>
              <input
                type="number"
                min={1}
                value={customEndIdx}
                onChange={(e) => setCustomEndIdx(e.target.value)}
                className="w-28 h-10 px-3 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[9px] font-black uppercase text-slate-400 mb-1">
                Order
              </label>
              <select
                value={customDirection}
                onChange={(e) => setCustomDirection(e.target.value as any)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none"
              >
                <option value="desc">Newest First (End → Start)</option>
                <option value="asc">Oldest First (Start → End)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={autoStopTail}
                onChange={(e) => setAutoStopTail(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Auto-stop empty tail</span>
            </label>

            <button
              type="button"
              disabled={isDeepScanning}
              onClick={() => {
                const s = Math.max(1, parseInt(customStartIdx, 10) || 1);
                const e = Math.max(s, parseInt(customEndIdx, 10) || s + 500);
                onStartDeepScan({
                  pids: activePids,
                  startIndex: s,
                  endIndex: e,
                  direction: customDirection,
                  autoStop: autoStopTail,
                  label: `Custom ${s.toLocaleString()}–${e.toLocaleString()}`,
                });
              }}
              className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[10px] font-black uppercase tracking-wider hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              Scan Custom Range
            </button>
          </div>
        )}
      </div>

      {deepScanProgress && (
        <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
            <span className="text-slate-700 dark:text-slate-200 font-mono">
              {deepScanProgress.currentRef || "Complete"}
            </span>
            <span className="text-amber-600 dark:text-amber-400">
              {deepScanProgress.probed} / {deepScanProgress.totalProbes} probed ·{" "}
              {deepScanProgress.foundCount} hidden found
              {deepScanProgress.durationMs
                ? ` (${(deepScanProgress.durationMs / 1000).toFixed(2)}s)`
                : ""}
            </span>
          </div>
          {deepScanProgress.totalProbes > 0 && (
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-200"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (deepScanProgress.probed / deepScanProgress.totalProbes) * 100
                    )
                  )}%`,
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
