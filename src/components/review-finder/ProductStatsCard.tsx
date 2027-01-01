"use client";

import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { ShoppingBag, Radar } from "lucide-react";

interface ProductStatsCardProps {
  productMeta: {
    title?: string;
    imageUrl?: string;
    price?: number;
    mrp?: number;
    discount?: string;
    rating?: number;
    fAssured?: boolean;
  };
  totalReviewsCount: number;
  loadedCount: number;
  showingCount: number;
  verifiedCount: number;
  photoCount: number;
  primaryPid: string;
  variantPids: string[];
  onJumpToDeepScan: () => void;
}

export function ProductStatsCard({
  productMeta,
  totalReviewsCount,
  loadedCount,
  showingCount,
  verifiedCount,
  photoCount,
  primaryPid,
  variantPids,
  onJumpToDeepScan,
}: ProductStatsCardProps) {
  const [imgSrc, setImgSrc] = useState<string>("");
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  // Use same-origin image proxy cleanly so product images ALWAYS load and never poison canvas CORS cache
  useEffect(() => {
    setImgFailed(false);
    if (productMeta.imageUrl) {
      setImgSrc(
        `/api/tools/image-proxy?url=${encodeURIComponent(productMeta.imageUrl)}`
      );
    } else {
      setImgSrc("");
    }
  }, [productMeta.imageUrl]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {imgSrc && !imgFailed ? (
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 border border-slate-100 dark:border-slate-700 overflow-hidden shadow-xs">
              <img
                src={imgSrc}
                alt={productMeta.title || "Product"}
                className="w-full h-full object-contain"
                loading="eager"
                onError={() => {
                  if (imgSrc.startsWith("/api/tools/image-proxy") && productMeta.imageUrl) {
                    setImgSrc(productMeta.imageUrl);
                  } else {
                    setImgFailed(true);
                  }
                }}
              />
            </div>
          ) : (
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 p-2 flex flex-col items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
              <ShoppingBag className="w-6 h-6 sm:w-7 sm:h-7 opacity-80" />
              <span className="text-[9px] font-bold mt-1">Flipkart</span>
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Flipkart Verified
              </span>
              {productMeta.fAssured === true && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black italic bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/50">
                  fAssured
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {productMeta.title || "Flipkart Product"}
            </h3>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              {productMeta.price ? (
                <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                  ₹{productMeta.price.toLocaleString("en-IN")}
                </span>
              ) : null}
              {productMeta.mrp &&
              productMeta.price &&
              productMeta.mrp > productMeta.price ? (
                <span className="text-xs text-slate-400 line-through">
                  ₹{productMeta.mrp.toLocaleString("en-IN")}
                </span>
              ) : null}
              {productMeta.discount ? (
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {productMeta.discount}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {variantPids.length > 0 && (
          <button
            type="button"
            onClick={onJumpToDeepScan}
            className="self-start sm:self-center h-10 px-4 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <Radar className="w-3.5 h-3.5" />
            <span>Check Hidden Reviews</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111827]">
          <p className="text-[9px] font-black uppercase text-slate-400">Reported</p>
          <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
            {totalReviewsCount || loadedCount}
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111827]">
          <p className="text-[9px] font-black uppercase text-slate-400">Loaded</p>
          <p className="text-sm sm:text-base font-black text-blue-600 dark:text-blue-400">
            {loadedCount}
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111827]">
          <p className="text-[9px] font-black uppercase text-slate-400">Showing</p>
          <p className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400">
            {showingCount}
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111827]">
          <p className="text-[9px] font-black uppercase text-slate-400">Verified</p>
          <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
            {verifiedCount}
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111827]">
          <p className="text-[9px] font-black uppercase text-slate-400">With Photos</p>
          <p className="text-sm sm:text-base font-black text-purple-600 dark:text-purple-400">
            {photoCount}
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111827]">
          <p className="text-[9px] font-black uppercase text-slate-400">Variant PIDs</p>
          <p className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400">
            {variantPids.length || 1}
          </p>
        </div>
      </div>

      {variantPids.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="font-black uppercase tracking-wider text-slate-400 mr-1">
            Verified Sibling PIDs:
          </span>
          {variantPids.map((vp) => (
            <span
              key={vp}
              className={`px-2 py-0.5 rounded-md font-mono font-bold ${
                vp === primaryPid
                  ? "bg-blue-600/15 text-blue-600 dark:text-blue-400 border border-blue-500/20"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {vp}
            </span>
          ))}
        </div>
      )}
    </motion.div>
  );
}
