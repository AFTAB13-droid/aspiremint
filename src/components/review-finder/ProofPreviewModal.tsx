"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Download, Sparkles, RefreshCw } from "lucide-react";

interface ProofPreviewModalProps {
  isOpen: boolean;
  isGenerating: boolean;
  previewDataUrl: string | null;
  authorName?: string;
  isGuest: boolean;
  onClose: () => void;
  onDownload: () => void;
  onAutofill?: () => void;
}

export function ProofPreviewModal({
  isOpen,
  isGenerating,
  previewDataUrl,
  authorName,
  isGuest,
  onClose,
  onDownload,
  onAutofill,
}: ProofPreviewModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center p-3 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/80 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            className="relative w-full max-w-5xl bg-white dark:bg-[#0E1526] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] z-10"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white uppercase tracking-tight">
                  AspireMint Verified Review SS
                </h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  {authorName ? `Reviewer: ${authorName}` : "Instant Verified Render"}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-100 dark:bg-[#090E1A] flex items-center justify-center min-h-[280px]">
              {isGenerating ? (
                <div className="flex flex-col items-center gap-3 py-12">
                  <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
                  <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                    Rendering review screenshot...
                  </p>
                </div>
              ) : previewDataUrl ? (
                <img
                  src={previewDataUrl}
                  alt="AspireMint Verified Review Screenshot"
                  className="w-full h-auto rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl"
                />
              ) : (
                <p className="text-xs font-bold text-rose-500">
                  Could not generate preview.
                </p>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
              {!isGuest && onAutofill && (
                <button
                  type="button"
                  disabled={isGenerating || !previewDataUrl}
                  onClick={onAutofill}
                  className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto Fill to Refund</span>
                </button>
              )}
              <button
                type="button"
                disabled={isGenerating || !previewDataUrl}
                onClick={onDownload}
                className="h-10 px-5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Review SS Download</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
