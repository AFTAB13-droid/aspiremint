"use client";

import React, { useState } from "react";
import {
  Star,
  ShieldCheck,
  MapPin,
  Calendar,
  Maximize2,
  ThumbsUp,
  Sparkles,
  Copy,
  Check,
  Download,
  RefreshCw,
  ExternalLink,
  Eye,
} from "lucide-react";
import type { FlipkartReview } from "@/modules/review-finder/types";

interface ReviewCardProps {
  review: FlipkartReview;
  isGuest: boolean;
  isDownloading: boolean;
  isCopied: boolean;
  onCopyLink: (permalink: string, id: string) => void;
  onDownloadProof: (permalink: string, id: string) => void;
  onPreviewProof: (review: FlipkartReview) => void;
  onAutofill: (review: FlipkartReview) => void;
  onOpenPhoto: (url: string) => void;
  onJumpToDeepScan: () => void;
}

export const ReviewCard = React.memo(function ReviewCard({
  review,
  isGuest,
  isDownloading,
  isCopied,
  onCopyLink,
  onDownloadProof,
  onPreviewProof,
  onAutofill,
  onOpenPhoto,
  onJumpToDeepScan,
}: ReviewCardProps) {
  const [expanded, setExpanded] = useState(false);

  const ratingNum = Number(review.rating) || 5;
  const hasImages = Array.isArray(review.images) && review.images.length > 0;
  const isLongText = (review.text || "").length > 260;
  const displayText =
    isLongText && !expanded ? `${review.text!.slice(0, 260)}...` : review.text;

  return (
    <div className="w-full bg-white dark:bg-[#0E1526] rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-100 dark:border-slate-800 shadow-[0_4px_20px_rgba(0,0,0,0.03)] dark:shadow-none hover:shadow-md transition-all space-y-3.5 sm:space-y-4 relative overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`h-9 px-3 rounded-xl flex items-center justify-center gap-1 text-white font-black text-xs shrink-0 shadow-sm ${
              ratingNum >= 4
                ? "bg-emerald-600"
                : ratingNum === 3
                ? "bg-amber-500"
                : "bg-rose-500"
            }`}
          >
            <span>{ratingNum}</span>
            <Star className="w-3 h-3 fill-white" />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white uppercase tracking-tight truncate">
                {review.title || "Customer Review"}
              </h4>
              {review.fromDeepScan && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[8px] font-black uppercase">
                  Hidden Tail
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-400 mt-0.5">
              <span className="text-slate-800 dark:text-slate-200 uppercase font-black">
                {review.name || "Flipkart Customer"}
              </span>
              {review.verified && (
                <span className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Certified Buyer</span>
                </span>
              )}
              {review.location && (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <MapPin className="w-3 h-3" />
                  <span>{review.location}</span>
                </span>
              )}
              {review.date && (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Calendar className="w-3 h-3" />
                  <span>{review.date}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {review.attributes && (
          <span className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#111827] text-slate-600 dark:text-slate-400 text-[9px] font-bold uppercase tracking-wider border border-slate-200/50 dark:border-slate-800 self-start sm:self-auto shrink-0">
            {review.attributes}
          </span>
        )}
      </div>

      {review.text && (
        <div className="space-y-1">
          <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap select-text">
            {displayText}
          </p>
          {isLongText && (
            <button
              type="button"
              onClick={() => setExpanded((p) => !p)}
              className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {expanded ? "Show less" : "Read more"}
            </button>
          )}
        </div>
      )}

      {hasImages && (
        <div className="pt-1">
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block mb-2">
            Customer Photos ({review.images!.length}):
          </span>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {review.images!.map((imgUrl, imgIdx) => (
              <div
                key={imgIdx}
                onClick={() => onOpenPhoto(imgUrl)}
                className="relative h-20 w-20 sm:h-24 sm:w-24 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 group/img cursor-pointer shrink-0"
              >
                <img
                  src={imgUrl}
                  alt="Review attachment"
                  className="w-full h-full object-cover group-hover/img:scale-110 transition-transform duration-300"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-white">
                  <Maximize2 className="w-4 h-4" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-slate-400 text-[10px] font-black uppercase">
          <ThumbsUp className="w-3.5 h-3.5 text-slate-400" />
          <span>{review.helpful ? `${review.helpful} Helpful` : "Helpful feedback"}</span>
          {review.ref && (
            <span
              className={`px-2 py-0.5 rounded-md font-mono text-[9px] font-bold lowercase ${
                review.fromDeepScan
                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                  : "bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400"
              }`}
              title="Flipkart Review Reference"
            >
              Ref: {review.ref}
            </span>
          )}
          {!review.ref && !isGuest && (
            <button
              type="button"
              onClick={onJumpToDeepScan}
              className="ml-1 text-amber-500 hover:underline cursor-pointer"
            >
              Get &lt;PID&gt;:&lt;N&gt; via Hard Scan ↓
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {!isGuest && (
            <button
              type="button"
              onClick={() => onAutofill(review)}
              className="flex-1 sm:flex-initial h-10 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-[10px] font-black uppercase tracking-wider transition-all shadow-md shadow-blue-600/25 flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-200" />
              <span>Auto Fill</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onCopyLink(review.permalink || "", review.id)}
            disabled={!review.permalink}
            className="flex-1 sm:flex-initial h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#111827] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {isCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span className="text-emerald-500">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onPreviewProof(review)}
            className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#111827] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
            title="Preview Review Screenshot"
          >
            <Eye className="w-3.5 h-3.5 text-blue-500" />
            <span>Preview</span>
          </button>

          <button
            type="button"
            onClick={() => onDownloadProof(review.permalink || "", review.id)}
            disabled={isDownloading}
            className="flex-1 sm:flex-initial h-10 px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[10px] font-black uppercase tracking-wider transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-60 cursor-pointer"
          >
            {isDownloading ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Rendering...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Review SS Download</span>
              </>
            )}
          </button>

          {review.permalink && (
            <a
              href={review.permalink}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-[#111827] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center transition-all active:scale-95 shrink-0"
              title="Open review on Flipkart"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
});
