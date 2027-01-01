"use client";

import React from "react";
import {
  Search,
  Star,
  X,
  Image as ImageIcon,
  ShieldCheck,
  UserCheck,
  Radar,
  FileSpreadsheet,
} from "lucide-react";
import type { FlipkartReview } from "@/modules/review-finder/types";

interface FilterToolbarProps {
  reviews: FlipkartReview[];
  ratingFilter: string;
  setRatingFilter: (v: string) => void;
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  fromMonth: string;
  setFromMonth: (v: string) => void;
  toMonth: string;
  setToMonth: (v: string) => void;
  availableMonths: string[];
  withPhotosOnly: boolean;
  setWithPhotosOnly: React.Dispatch<React.SetStateAction<boolean>>;
  verifiedOnly: boolean;
  setVerifiedOnly: React.Dispatch<React.SetStateAction<boolean>>;
  namedBuyersOnly: boolean;
  setNamedBuyersOnly: React.Dispatch<React.SetStateAction<boolean>>;
  namedCount: number;
  deepScanOnly: boolean;
  setDeepScanOnly: React.Dispatch<React.SetStateAction<boolean>>;
  hiddenCount: number;
  sortBy: "default" | "recent" | "oldest" | "rating-high" | "rating-low" | "helpful";
  setSortBy: (v: any) => void;
  onResetFilters: () => void;
  onExportCsv: () => void;
  onFilterChanged: () => void;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  if (!y || !m) return monthKey;
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

export function FilterToolbar({
  reviews,
  ratingFilter,
  setRatingFilter,
  searchQuery,
  setSearchQuery,
  fromMonth,
  setFromMonth,
  toMonth,
  setToMonth,
  availableMonths,
  withPhotosOnly,
  setWithPhotosOnly,
  verifiedOnly,
  setVerifiedOnly,
  namedBuyersOnly,
  setNamedBuyersOnly,
  namedCount,
  deepScanOnly,
  setDeepScanOnly,
  hiddenCount,
  sortBy,
  setSortBy,
  onResetFilters,
  onExportCsv,
  onFilterChanged,
}: FilterToolbarProps) {
  const hasActiveFilter =
    Boolean(searchQuery) ||
    ratingFilter !== "ALL" ||
    Boolean(fromMonth) ||
    Boolean(toMonth) ||
    withPhotosOnly ||
    verifiedOnly ||
    namedBuyersOnly ||
    deepScanOnly;

  return (
    <div className="w-full p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0E1526] border border-slate-100 dark:border-slate-800 shadow-sm space-y-3.5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 shrink-0 mr-1">
            Rating:
          </span>
          {["ALL", "5", "4", "3", "2", "1"].map((star) => {
            const isSelected = ratingFilter === star;
            const count =
              star === "ALL"
                ? reviews.length
                : reviews.filter(
                    (r) => Math.round(Number(r.rating)) === parseInt(star, 10)
                  ).length;

            return (
              <button
                key={star}
                type="button"
                onClick={() => {
                  setRatingFilter(star);
                  onFilterChanged();
                }}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all shrink-0 cursor-pointer ${
                  isSelected
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200/50 dark:border-slate-800"
                }`}
              >
                {star !== "ALL" && (
                  <Star
                    className={`w-3 h-3 ${
                      isSelected ? "fill-white" : "fill-amber-400 text-amber-400"
                    }`}
                  />
                )}
                <span>{star === "ALL" ? "All" : `${star}★`}</span>
                <span className="text-[9px] opacity-70">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <input
            type="text"
            placeholder="Search name, text, PID:index..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              onFilterChanged();
            }}
            className="w-full h-10 pl-9 pr-7 rounded-xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                onFilterChanged();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setWithPhotosOnly((p) => !p);
              onFilterChanged();
            }}
            className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
              withPhotosOnly
                ? "bg-purple-600 text-white"
                : "bg-slate-50 dark:bg-[#111827] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800"
            }`}
          >
            <ImageIcon className="w-3 h-3" />
            <span>Photos Only</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setVerifiedOnly((p) => !p);
              onFilterChanged();
            }}
            className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
              verifiedOnly
                ? "bg-teal-600 text-white"
                : "bg-slate-50 dark:bg-[#111827] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800"
            }`}
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Verified Only</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNamedBuyersOnly((p) => !p);
              onFilterChanged();
            }}
            title="Hide anonymous Flipkart Customer entries and show reviews with real buyer names"
            className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
              namedBuyersOnly
                ? "bg-blue-600 text-white"
                : "bg-slate-50 dark:bg-[#111827] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800"
            }`}
          >
            <UserCheck className="w-3 h-3" />
            <span>Named Buyers ({namedCount})</span>
          </button>

          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setDeepScanOnly((p) => !p);
                onFilterChanged();
              }}
              className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
                deepScanOnly
                  ? "bg-amber-600 text-white"
                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
              }`}
            >
              <Radar className="w-3 h-3" />
              <span>Hidden Only ({hiddenCount})</span>
            </button>
          )}

          {availableMonths.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                aria-label="From month"
                value={fromMonth}
                onChange={(e) => {
                  setFromMonth(e.target.value);
                  onFilterChanged();
                }}
                className="h-8 px-2 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300 outline-none"
              >
                <option value="">From · any month</option>
                {availableMonths.map((mk) => (
                  <option key={mk} value={mk}>
                    From · {formatMonthLabel(mk)}
                  </option>
                ))}
              </select>
              <select
                aria-label="To month"
                value={toMonth}
                onChange={(e) => {
                  setToMonth(e.target.value);
                  onFilterChanged();
                }}
                className="h-8 px-2 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300 outline-none"
              >
                <option value="">To · any month</option>
                {availableMonths.map((mk) => (
                  <option key={mk} value={mk}>
                    To · {formatMonthLabel(mk)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-black uppercase text-slate-400">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-8 px-2 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-[10px] font-black uppercase text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="recent">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="default">Flipkart Order</option>
              <option value="rating-high">Highest Rating</option>
              <option value="rating-low">Lowest Rating</option>
              <option value="helpful">Most Helpful</option>
            </select>
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={onResetFilters}
              className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[9px] font-black uppercase text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
            >
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
          >
            <FileSpreadsheet className="w-3 h-3" />
            <span>CSV</span>
          </button>
        </div>
      </div>
    </div>
  );
}
