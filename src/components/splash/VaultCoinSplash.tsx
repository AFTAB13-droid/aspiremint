"use client";

import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";

interface SplashProps {
  containerMode?: boolean;
  soundEnabled?: boolean;
  onComplete?: () => void;
  isMobilePreview?: boolean;
}

export const VaultCoinSplash: React.FC<SplashProps> = ({
  containerMode = false,
  onComplete,
  isMobilePreview = false,
}) => {
  const [phase, setPhase] = useState<1 | 2 | 3>(1);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(2), 550);
    const t2 = setTimeout(() => setPhase(3), 1250);
    const t3 = setTimeout(() => {
      if (onComplete) onComplete();
    }, 2350);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [onComplete]);

  const containerClasses = containerMode
    ? "absolute inset-0 w-full h-full overflow-hidden select-none"
    : "fixed inset-0 z-[9999] w-screen h-screen overflow-hidden select-none";

  return (
    <div
      className={`${containerClasses} flex flex-col items-center justify-center bg-white text-slate-900 font-sans`}
    >
      {/* Skip Button */}
      {onComplete && !containerMode && (
        <motion.button
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          onClick={onComplete}
          className="absolute top-5 right-5 z-30 px-3.5 py-1.5 rounded-full bg-white/90 hover:bg-white border border-blue-100 shadow-sm text-[11px] font-bold text-slate-500 hover:text-blue-600 backdrop-blur-md transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
        >
          <span>Skip</span>
          <span className="text-blue-500 font-bold">›</span>
        </motion.button>
      )}

      {/* Android App Light System Theme Background: White + Blue + Light Pink + Small Lavender */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden bg-gradient-to-br from-[#eff6ff] via-white to-[#fdf2f8]">
        {/* Top-Left Soft Blue Glow */}
        <div className="absolute -top-24 -left-24 w-[360px] h-[360px] bg-blue-200/45 rounded-full blur-[95px]" />
        {/* Bottom-Right Light Pink Glow */}
        <div className="absolute -bottom-24 -right-24 w-[360px] h-[360px] bg-pink-200/50 rounded-full blur-[95px]" />
        {/* Small Centered Lavender Accent Glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[260px] h-[260px] bg-violet-200/35 rounded-full blur-[80px]" />
      </div>

      {/* Centered Android Adaptive App Icon + Wordmark */}
      <div className="relative flex flex-col items-center z-10">
        {/* Android App Icon Squircle */}
        <motion.div
          initial={{ scale: 0.65, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex items-center justify-center"
        >
          {/* Subtle Lavender-Blue Pulse Ring */}
          <motion.div
            initial={{ scale: 0.9, opacity: 0.6 }}
            animate={{ scale: [1, 1.18, 1], opacity: [0.45, 0.15, 0.45] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            className={`absolute ${
              isMobilePreview ? "w-28 h-28 rounded-[30px]" : "w-32 h-32 rounded-[34px]"
            } bg-gradient-to-tr from-blue-300/40 via-violet-300/35 to-pink-300/40 blur-md`}
          />

          {/* Adaptive Squircle Icon Container */}
          <div
            className={`relative ${
              isMobilePreview ? "w-24 h-24 rounded-[26px]" : "w-28 h-28 rounded-[32px]"
            } p-[2.5px] bg-gradient-to-br from-blue-500 via-violet-400 to-pink-400 shadow-[0_18px_40px_rgba(59,130,246,0.18),0_8px_20px_rgba(244,114,182,0.14)]`}
          >
            <div
              className={`w-full h-full ${
                isMobilePreview ? "rounded-[24px]" : "rounded-[30px]"
              } bg-white flex items-center justify-center relative overflow-hidden`}
            >
              {/* Soft inner pastel sheen */}
              <div className="absolute inset-0 bg-gradient-to-br from-blue-50/70 via-white to-pink-50/70" />

              {/* Geometric AspireMint Monogram */}
              <svg
                viewBox="0 0 100 100"
                className={`${isMobilePreview ? "w-14 h-14" : "w-16 h-16"} relative z-10`}
                fill="none"
              >
                <motion.path
                  d="M16 76L36 24L50 58L64 24L84 76"
                  stroke="url(#androidAppGrad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.8, ease: "easeInOut" }}
                />
                <motion.path
                  d="M25 56H41"
                  stroke="#3b82f6"
                  strokeWidth="7.5"
                  strokeLinecap="round"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: 0.45, duration: 0.35 }}
                  style={{ originX: 0 }}
                />
                <defs>
                  <linearGradient id="androidAppGrad" x1="16" y1="24" x2="84" y2="76" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#2563eb" />
                    <stop offset="52%" stopColor="#8b5cf6" />
                    <stop offset="100%" stopColor="#ec4899" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          </div>
        </motion.div>

        {/* App Name Typography */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{
            opacity: phase >= 2 ? 1 : 0,
            y: phase >= 2 ? 0 : 14,
          }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="mt-6 flex flex-col items-center text-center"
        >
          <div className="flex items-center gap-1">
            <span
              className={`${
                isMobilePreview ? "text-2xl" : "text-3xl"
              } font-black tracking-[0.16em] text-slate-900`}
            >
              ASPIRE
            </span>
            <span
              className={`${
                isMobilePreview ? "text-2xl" : "text-3xl"
              } font-black tracking-[0.16em] bg-clip-text text-transparent bg-gradient-to-r from-blue-600 via-violet-500 to-pink-500`}
            >
              MINT
            </span>
          </div>

          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{
              opacity: phase === 3 ? 1 : 0,
              scale: phase === 3 ? 1 : 0.94,
            }}
            transition={{ duration: 0.35 }}
            className="mt-2.5 flex items-center gap-2 px-3.5 py-1 rounded-full bg-gradient-to-r from-blue-50 via-violet-50 to-pink-50 border border-blue-100/80 shadow-sm"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">
              100% CashBack • Deals
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-pink-400" />
          </motion.div>
        </motion.div>
      </div>

      {/* Android-Style Bottom Loading Bar & Brand Footer */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3 w-44 sm:w-52">
        <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
          <motion.div
            initial={{ width: "0%" }}
            animate={{ width: "100%" }}
            transition={{ duration: 2.2, ease: [0.65, 0, 0.35, 1] }}
            className="h-full bg-gradient-to-r from-blue-500 via-violet-400 to-pink-400 rounded-full"
          />
        </div>
        <span className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-400">
          Launching App
        </span>
      </div>
    </div>
  );
};
