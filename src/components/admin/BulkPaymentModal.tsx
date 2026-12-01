"use client";

import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Check } from "lucide-react";

interface BulkPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  count: number;
  totalAmount: number;
  onConfirm: (transactionId: string, paidBy: string) => void;
  loading: boolean;
  payers: { _id: string; name: string; isSelf?: boolean }[];
}

export function BulkPaymentModal({ 
  isOpen, 
  onClose,
  count,
  totalAmount, 
  onConfirm, 
  loading,
  payers = [] 
}: BulkPaymentModalProps) {
  const [transactionId, setTransactionId] = useState("");
  const [selectedPayers, setSelectedPayers] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) {
      setTransactionId("");
      setSelectedPayers([]);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const togglePayer = (payerName: string) => {
    setSelectedPayers((prev) =>
      prev.includes(payerName)
        ? prev.filter((name) => name !== payerName)
        : [...prev, payerName]
    );
  };

  const formattedPaidBy = selectedPayers.join(" / ");

  const handleConfirm = () => {
    if (selectedPayers.length === 0) return;
    onConfirm(transactionId, formattedPaidBy);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-6">
      <motion.div 
        initial={{ opacity: 0 }} 
        animate={{ opacity: 1 }} 
        exit={{ opacity: 0 }} 
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-md" 
      />
      
      <motion.div 
        initial={{ scale: 0.9, opacity: 0, y: 50 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.9, opacity: 0, y: 50 }}
        className="relative w-full max-w-xl bg-white rounded-[32px] md:rounded-[40px] shadow-2xl overflow-hidden max-h-[95vh] flex flex-col"
      >
        {/* Header Design */}
        <div className="bg-indigo-600 p-8 md:p-10 text-white relative shrink-0">
          <div className="absolute top-0 right-0 h-32 w-32 bg-white/10 blur-3xl rounded-full -mr-10 -mt-10 pointer-events-none" />
          
          <button 
            onClick={onClose}
            className="md:hidden absolute top-6 left-6 h-8 w-8 flex items-center justify-center rounded-full bg-white/10 border border-white/10 text-white/80 hover:text-white hover:bg-white/20 transition-all z-10"
          >
             <svg className="w-4 h-4 pr-[1px]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M15 19l-7-7 7-7" /></svg>
          </button>

          <h2 className="text-2xl md:text-3xl font-black uppercase tracking-tight mb-2 text-center md:text-left mt-6 md:mt-0">Payout Authorization</h2>
          <div className="flex flex-row items-center justify-center md:justify-start gap-4 md:gap-6 mt-4 md:mt-6 relative z-10">
             <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl px-4 md:px-5 py-3 flex-1 md:flex-none">
                <span className="text-[8px] md:text-[9px] font-black uppercase tracking-widest text-indigo-100 block mb-1">Items</span>
                <span className="text-lg md:text-xl font-black">{count}</span>
             </div>
             <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl px-4 md:px-5 py-3 flex-1 md:flex-none text-right md:text-left">
                <span className="text-[8px] md:text-[9px] font-black uppercase tracking-widest text-indigo-100 block mb-1">Refund Sum</span>
                <span className="text-lg md:text-xl font-black">₹{totalAmount.toLocaleString()}</span>
             </div>
          </div>
        </div>

        <div className="p-8 md:p-10 space-y-8 overflow-y-auto custom-scrollbar">
           <div className="space-y-6">
              <div>
                 <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2.5 ml-1">Universal Transaction ID (Optional)</label>
                 <input 
                    type="text" 
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="Enter Shared UTR / Transaction Reference"
                    className="w-full h-16 bg-slate-50 border border-slate-100 rounded-[22px] px-6 text-sm font-bold text-slate-900 outline-none focus:bg-white focus:ring-4 focus:ring-indigo-100 transition-all"
                 />
                 <p className="text-[9px] font-black text-slate-300 uppercase tracking-widest mt-2 ml-1">If empty, a batch-specific ID will be auto-generated</p>
              </div>

              <div>
                  <div className="flex items-center justify-between mb-2.5 ml-1">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      Paid By (Select One or Multiple Payers)
                    </label>
                    {selectedPayers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedPayers([])}
                        className="text-[10px] font-black text-rose-500 hover:text-rose-600 uppercase tracking-wider"
                      >
                        Clear ({selectedPayers.length})
                      </button>
                    )}
                  </div>

                  {payers.length === 0 ? (
                    <div className="p-4 rounded-[22px] bg-slate-50 border border-slate-100 text-xs font-bold text-slate-400 text-center">
                      No payers found. Add payers in Manage Payers.
                    </div>
                  ) : (
                    <div className="max-h-52 overflow-y-auto custom-scrollbar rounded-[22px] bg-slate-50 border border-slate-100 p-2.5 space-y-1.5">
                      {payers.map((payer) => {
                        const isSelected = selectedPayers.includes(payer.name);
                        return (
                          <button
                            key={payer._id || payer.name}
                            type="button"
                            onClick={() => togglePayer(payer.name)}
                            className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl text-left transition-all border ${
                              isSelected
                                ? "bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-600/20"
                                : "bg-white border-slate-100 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/40"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-xs md:text-sm font-black tracking-tight truncate">
                                {payer.name}
                              </span>
                              {payer.isSelf && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-widest shrink-0 ${
                                    isSelected
                                      ? "bg-white/20 text-white"
                                      : "bg-indigo-50 text-indigo-600"
                                  }`}
                                >
                                  You
                                </span>
                              )}
                            </div>
                            <div
                              className={`h-5 w-5 rounded-lg flex items-center justify-center shrink-0 transition-all border ${
                                isSelected
                                  ? "bg-white text-indigo-600 border-white"
                                  : "bg-slate-50 border-slate-200 text-transparent"
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedPayers.length > 0 && (
                    <div className="mt-2.5 px-4 py-2.5 rounded-2xl bg-indigo-50/80 border border-indigo-100">
                      <span className="text-[9px] font-black text-indigo-400 uppercase tracking-widest block mb-0.5">
                        Display Preview (Email & UI)
                      </span>
                      <p className="text-xs font-black text-indigo-900 break-words leading-snug">
                        {formattedPaidBy}
                      </p>
                    </div>
                  )}
               </div>
           </div>

           <div className="flex flex-col-reverse md:flex-row gap-3 md:gap-4 mt-2 md:mt-0">
              <button 
                onClick={onClose}
                className="w-full md:flex-1 h-14 md:h-16 bg-slate-50 text-slate-400 text-[11px] font-black uppercase tracking-widest rounded-2xl hover:bg-slate-100 transition-all"
              >
                Abort
              </button>
              <button 
                disabled={loading || selectedPayers.length === 0}
                onClick={handleConfirm}
                className="w-full md:flex-[2] h-14 md:h-16 bg-indigo-600 text-white text-[11px] font-black uppercase tracking-[0.2em] rounded-2xl shadow-xl shadow-indigo-600/30 hover:bg-indigo-700 active:scale-[0.98] transition-all flex items-center justify-center gap-3 disabled:opacity-50"
              >
                {loading ? (
                  <div className="h-5 w-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
                    <span>Authorize Batch Payment</span>
                  </>
                )}
              </button>
           </div>
        </div>
      </motion.div>
    </div>
  );
}
