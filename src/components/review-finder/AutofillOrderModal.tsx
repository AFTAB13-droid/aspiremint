"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  X,
  Star,
  Search,
  RefreshCw,
  Calendar,
  ArrowRight,
} from "lucide-react";
import type { FlipkartReview } from "@/modules/review-finder/types";

interface AutofillOrderModalProps {
  isOpen: boolean;
  selectedReview: FlipkartReview | null;
  orderSearchQuery: string;
  setOrderSearchQuery: (v: string) => void;
  loadingOrders: boolean;
  filteredOrders: any[];
  attachingOrderId: string | null;
  inputUrl: string;
  onClose: () => void;
  onSelectOrder: (order: any) => void;
  onViewAllOrders: () => void;
}

export function AutofillOrderModal({
  isOpen,
  selectedReview,
  orderSearchQuery,
  setOrderSearchQuery,
  loadingOrders,
  filteredOrders,
  attachingOrderId,
  inputUrl,
  onClose,
  onSelectOrder,
  onViewAllOrders,
}: AutofillOrderModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="relative w-full max-w-xl max-h-[90vh] bg-white dark:bg-[#0E1526] rounded-[28px] sm:rounded-[36px] border border-slate-100 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden z-10"
          >
            <div className="p-5 sm:p-6 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-500" />
                  <span>Auto-Fill to Refund</span>
                </h3>
                <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mt-0.5">
                  Select a pending order to attach this 1080p AspireMint review proof
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedReview && (
              <div className="px-5 sm:px-6 pt-3 pb-2 shrink-0">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#111827] border border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase text-slate-900 dark:text-white truncate">
                        {selectedReview.name || "Customer Review"}
                      </span>
                      <div className="flex items-center gap-0.5 text-amber-500 text-[10px] font-black">
                        <Star className="w-3 h-3 fill-amber-500" />
                        <span>{selectedReview.rating}</span>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {selectedReview.title ||
                        selectedReview.text ||
                        "Verified purchase review"}
                    </p>
                  </div>
                  <span className="px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[9px] font-black uppercase tracking-wider shrink-0">
                    Proof Ready
                  </span>
                </div>
              </div>
            )}

            <div className="px-5 sm:px-6 py-2 shrink-0">
              <div className="relative">
                <input
                  type="text"
                  value={orderSearchQuery}
                  onChange={(e) => setOrderSearchQuery(e.target.value)}
                  placeholder="Search your pending orders by ID, Brand, Product..."
                  className="w-full h-11 pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-500 transition-all"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-2 space-y-2.5">
              {loadingOrders ? (
                <div className="py-12 flex flex-col items-center justify-center text-center">
                  <RefreshCw className="w-6 h-6 text-blue-500 animate-spin mb-3" />
                  <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                    Loading your pending refunds...
                  </p>
                </div>
              ) : filteredOrders.length > 0 ? (
                filteredOrders.map((ord) => {
                  const isAttaching = attachingOrderId === ord._id;
                  const isMatching =
                    (inputUrl && ord.productLink && inputUrl.includes(ord.productLink)) ||
                    (ord.productLink && inputUrl.includes(ord.productLink));

                  return (
                    <div
                      key={ord._id}
                      className={`p-3.5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isMatching
                          ? "bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800/60"
                          : "bg-white dark:bg-[#111827] border-slate-100 dark:border-slate-800/80 hover:border-slate-200"
                      }`}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-[9px] font-black uppercase tracking-wider">
                            {ord.brandName || "Brand"}
                          </span>
                          <span className="text-[11px] font-mono font-black text-slate-900 dark:text-white select-all">
                            {ord.userOrderId}
                          </span>
                          {isMatching && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[8px] font-black uppercase tracking-wider flex items-center gap-1">
                              <Sparkles className="w-2.5 h-2.5" />
                              <span>Matching Product</span>
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <div className="flex items-center gap-1">
                            <span className="text-slate-400 uppercase text-[9px] font-black">
                              Review Name:
                            </span>
                            <span className="text-slate-800 dark:text-slate-200 font-black">
                              {ord.reviewName || "Not specified"}
                            </span>
                          </div>
                          <span>•</span>
                          <div className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>
                              {ord.createdAt
                                ? new Date(ord.createdAt).toLocaleDateString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })
                                : "N/A"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectOrder(ord)}
                        disabled={isAttaching}
                        className="w-full sm:w-auto h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider transition-all shadow-md shadow-blue-600/20 flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50 shrink-0 cursor-pointer"
                      >
                        {isAttaching ? (
                          <>
                            <RefreshCw className="w-3 h-3 animate-spin" />
                            <span>Uploading...</span>
                          </>
                        ) : (
                          <>
                            <span>Attach &amp; Open</span>
                            <ArrowRight className="w-3 h-3" />
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                    {orderSearchQuery
                      ? "No matching orders found."
                      : "No pending, cancelled, or rejected orders found."}
                  </p>
                  <button
                    type="button"
                    onClick={onViewAllOrders}
                    className="mt-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider cursor-pointer"
                  >
                    View All Orders
                  </button>
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] font-bold text-slate-400 shrink-0">
              <span>{filteredOrders.length} Eligible Orders</span>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1 text-slate-500 hover:text-slate-800 dark:hover:text-white uppercase font-black tracking-wider cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
