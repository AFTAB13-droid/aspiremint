"use client";

import React from "react";
import {
  Search,
  X,
  ClipboardPaste,
  Trash2,
  RefreshCw,
  History,
  ShoppingBag,
  Zap,
} from "lucide-react";
import type { LocalSearchHistoryItem } from "@/modules/review-finder/types";

interface SearchBarProps {
  inputUrl: string;
  setInputUrl: (val: string) => void;
  isScanning: boolean;
  statusLog: string;
  scannedSlots: number;
  scanDurationMs: number | null;
  reviewsCount: number;
  fromCache: boolean;
  searchHistory: LocalSearchHistoryItem[];
  onScan: (url?: string, forceFresh?: boolean) => void;
  onStop: () => void;
  onClearAll: () => void;
  onPaste: () => void;
  onClearHistory: () => void;
}

export function SearchBar({
  inputUrl,
  setInputUrl,
  isScanning,
  statusLog,
  scannedSlots,
  scanDurationMs,
  reviewsCount,
  fromCache,
  searchHistory,
  onScan,
  onStop,
  onClearAll,
  onPaste,
  onClearHistory,
}: SearchBarProps) {
  return (
    <div className="w-full bg-white dark:bg-[#0E1526] p-3 sm:p-4 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onScan();
        }}
        className="flex flex-col sm:flex-row items-stretch gap-2.5"
      >
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Paste Flipkart / dl.flipkart.com / fkrt.it link (even inside WhatsApp text)..."
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            className="w-full h-14 sm:h-16 pl-12 pr-24 rounded-2xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 text-xs sm:text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-[#152037] focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all outline-none"
          />
          <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />

          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
            {inputUrl && (
              <button
                type="button"
                onClick={() => setInputUrl("")}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Clear URL input"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onPaste}
              className="h-8 px-2.5 rounded-xl bg-white dark:bg-[#1C2640] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-black uppercase tracking-wider hover:bg-slate-100 transition-all flex items-center gap-1 cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-blue-500" />
              <span>Paste</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {(inputUrl || reviewsCount > 0) && (
            <button
              type="button"
              onClick={onClearAll}
              className="w-full sm:w-auto h-14 sm:h-16 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-black text-xs uppercase tracking-wider active:scale-95 transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4 text-slate-400" />
              <span>Clear</span>
            </button>
          )}

          {isScanning ? (
            <button
              type="button"
              onClick={onStop}
              className="w-full sm:w-auto h-14 sm:h-16 px-8 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-rose-600/25 active:scale-95 transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Stop Scan</span>
            </button>
          ) : (
            <div className="flex items-stretch gap-2">
              <button
                type="submit"
                className="flex-1 sm:w-auto h-14 sm:h-16 px-8 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-blue-600/30 active:scale-95 transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Scan Reviews</span>
              </button>
              {fromCache && inputUrl && (
                <button
                  type="button"
                  onClick={() => onScan(inputUrl, true)}
                  title="Force fresh live scan bypassing cache"
                  className="h-14 sm:h-16 px-4 rounded-2xl bg-slate-100 dark:bg-[#111827] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Live Refresh</span>
                </button>
              )}
            </div>
          )}
        </div>
      </form>

      {(statusLog || isScanning) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            {isScanning ? (
              <div className="h-2 w-2 rounded-full bg-blue-500 animate-ping" />
            ) : (
              <div className="h-2 w-2 rounded-full bg-emerald-500" />
            )}
            <span>{statusLog || (isScanning ? "Streaming reviews..." : "Ready")}</span>
          </div>
          <div className="flex items-center gap-3">
            {fromCache && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[9px]">
                <Zap className="w-2.5 h-2.5" />
                Cached
              </span>
            )}
            {scannedSlots > 0 && (
              <span className="text-[10px] text-slate-400">{scannedSlots} requests</span>
            )}
            {scanDurationMs !== null && (
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                {(scanDurationMs / 1000).toFixed(2)}s
              </span>
            )}
            {reviewsCount > 0 && (
              <span className="text-blue-600 dark:text-blue-400 font-bold">
                {reviewsCount} loaded
              </span>
            )}
          </div>
        </div>
      )}

      {searchHistory.length > 0 && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <History className="w-3 h-3 text-blue-500" />
              Recent Searches (Private to this browser)
            </span>
            <button
              type="button"
              onClick={onClearHistory}
              className="text-[9px] font-black uppercase tracking-wider text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
            >
              Clear History
            </button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {searchHistory.map((item) => (
              <button
                key={item.pid}
                type="button"
                onClick={() => {
                  setInputUrl(item.url);
                  onScan(item.url);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 transition-all shrink-0 max-w-[230px] cursor-pointer text-left"
              >
                {item.imageUrl ? (
                  <img
                    src={`/api/tools/image-proxy?url=${encodeURIComponent(item.imageUrl)}`}
                    alt={item.title}
                    className="w-7 h-7 rounded-lg object-contain bg-white shrink-0 border border-slate-100"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-3.5 h-3.5" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-slate-800 dark:text-slate-200 truncate">
                    {item.title}
                  </p>
                  <p className="text-[9px] font-mono text-slate-400 truncate">
                    {item.pid}
                    {item.reviewCount ? ` · ${item.reviewCount} rev` : ""}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
