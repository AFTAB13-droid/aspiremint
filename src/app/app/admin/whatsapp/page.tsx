"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import {
  MessageSquare,
  Smartphone,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ShieldCheck,
  Zap,
  KeyRound,
  Clock,
  Activity,
  LogOut,
} from "lucide-react";
import toast from "react-hot-toast";

interface QueueItem {
  _id: string;
  phone: string;
  buyerName: string;
  eventType: string;
  orderId?: string;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  lastError?: string;
  createdAt: string;
}

interface WhatsAppStatus {
  configured: boolean;
  status: "CONNECTED" | "NOT_CONFIGURED" | "AUTH_ERROR" | "NOT_AUTHORIZED";
  provider?: "OPENWA" | "GREEN_API" | "AISENSY" | "META_CLOUD";
  displayPhoneNumber?: string;
  verifiedName?: string;
  qualityRating?: string;
  automatedAlertsEnabled?: boolean;
  error?: string;
  queue?: {
    pending: number;
    sent: number;
    failed: number;
    recent: QueueItem[];
  };
}

export default function AdminWhatsAppPage() {
  const [data, setData] = useState<WhatsAppStatus>({
    configured: false,
    status: "NOT_CONFIGURED",
    error: "Checking OpenWA gateway...",
  });
  const [loading, setLoading] = useState(true);
  const [flushing, setFlushing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // 8-Digit Pairing State
  const [pairPhone, setPairPhone] = useState("");
  const [pairing, setPairing] = useState(false);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Test Message State
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState(
    "🎉 AspireMint OpenWA Alert: Your 24x7 non-blocking WhatsApp notification gateway is live!"
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [lastSentResult, setLastSentResult] = useState<{ success: boolean; text: string } | null>(null);

  const fetchStatus = useCallback(async (showToast = false) => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/whatsapp");
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
        if (showToast) {
          if (json.data.status === "CONNECTED") {
            toast.success("OpenWA Gateway connected!");
          } else if (json.data.status === "NOT_AUTHORIZED") {
            toast("Gateway reachable — enter your 8-digit pairing code to connect", { icon: "📱" });
          } else {
            toast.error(json.data.error || "OpenWA requires configuration");
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch WhatsApp status:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleRequestPairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairPhone.trim()) {
      toast.error("Enter spare WhatsApp number with country code (e.g. 919876543210)");
      return;
    }
    setPairing(true);
    setPairingCode(null);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pair", phone: pairPhone }),
      });
      const json = await res.json();
      if (json.alreadyConnected) {
        toast.success(`Already connected: +${json.phone}`);
        fetchStatus(false);
      } else if (json.code) {
        setPairingCode(json.code);
        toast.success("8-Digit Pairing Code generated! Enter it in WhatsApp Linked Devices.");
      } else {
        toast.error(json.message || "Failed to generate pairing code");
      }
    } catch (err: any) {
      toast.error(err?.message || "Network error requesting pairing code");
    } finally {
      setPairing(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm("Disconnect the current WhatsApp number? You can immediately pair another number with a new 8-digit code.")) {
      return;
    }
    setDisconnecting(true);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      const json = await res.json();
      if (json.success) {
        setPairingCode(null);
        toast.success("Number disconnected! You can now pair a new number.");
        fetchStatus(false);
      } else {
        toast.error(json.message || "Failed to disconnect number");
      }
    } catch (err: any) {
      toast.error(err?.message || "Network error disconnecting");
    } finally {
      setDisconnecting(false);
    }
  };

  const handleFlushQueue = async () => {
    setFlushing(true);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "flush-queue" }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Queue flushed");
        fetchStatus(false);
      } else {
        toast.error(json.message || "Failed to flush queue");
      }
    } catch (err: any) {
      toast.error(err?.message || "Queue flush failed");
    } finally {
      setFlushing(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim() || !testMessage.trim()) {
      toast.error("Enter phone number and message text");
      return;
    }
    setSendingTest(true);
    setLastSentResult(null);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send-test",
          toPhone: testPhone,
          message: testMessage,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setLastSentResult({ success: true, text: `Queued/Sent! ID: ${json.messageId}` });
        toast.success("Test message queued to OpenWA!");
      } else {
        setLastSentResult({ success: false, text: json.error || json.message || "Failed to send" });
        toast.error(json.error || "Dispatch failed");
      }
    } catch (err: any) {
      setLastSentResult({ success: false, text: err?.message || "Network error" });
    } finally {
      setSendingTest(false);
    }
  };

  const isConnected = data.status === "CONNECTED";
  const isWaitingPair = data.status === "NOT_AUTHORIZED";

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#0B101D] text-slate-900 dark:text-slate-100 p-4 md:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight">OpenWA WhatsApp Gateway</h1>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
              Free 24×7 Self-Hosted Order, Refund &amp; Cancel Alerts (Non-Blocking Queue • Email Untouched)
            </p>
          </div>
        </div>

        <button
          onClick={() => fetchStatus(true)}
          disabled={loading}
          className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs font-black uppercase tracking-wider flex items-center gap-2 hover:bg-slate-50 transition-all shadow-sm"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Status</span>
        </button>
      </div>

      {/* Live Status Banner */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-3xl p-6 border shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          isConnected
            ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
            : isWaitingPair
              ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800"
              : "bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800"
        }`}
      >
        <div className="flex items-start gap-4">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              isConnected
                ? "bg-emerald-500 text-white"
                : isWaitingPair
                  ? "bg-amber-500 text-white"
                  : "bg-slate-200 dark:bg-slate-800 text-slate-500"
            }`}
          >
            {isConnected ? <CheckCircle2 className="w-6 h-6" /> : <AlertCircle className="w-6 h-6" />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-black uppercase tracking-tight">
                {isConnected
                  ? "Gateway Connected & Live"
                  : isWaitingPair
                    ? "Gateway Online — Awaiting 8-Digit Pairing"
                    : "Gateway Not Configured Yet"}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  data.automatedAlertsEnabled
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                Auto-Alerts: {data.automatedAlertsEnabled ? "ENABLED" : "PAUSED"}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mt-1">
              {isConnected
                ? `Linked Number: ${data.displayPhoneNumber || "Active"} • ${data.qualityRating || "Queue Active"}`
                : data.error || "Add OPENWA_BASE_URL, OPENWA_API_KEY, and WHATSAPP_AUTOMATED_NOTIFICATIONS=true in Vercel."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-500">
          <div className="px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
            Provider: <span className="font-black text-slate-900 dark:text-white">{data.provider || "NONE"}</span>
          </div>
          {isConnected && (
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={disconnecting}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-400 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{disconnecting ? "Disconnecting..." : "Disconnect / Switch Number"}</span>
            </button>
          )}
        </div>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: 8-Digit Pairing + Queue + Coverage */}
        <div className="lg:col-span-7 space-y-6">
          {/* 8-Digit Pairing Card */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-blue-600" />
              <h2 className="text-sm font-black uppercase tracking-wider">8-Digit WhatsApp Pairing</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pair a dedicated spare WhatsApp number directly from here (no QR scan needed). Your main live system and Email service remain unaffected.
            </p>

            <form onSubmit={handleRequestPairingCode} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pairPhone}
                  onChange={(e) => setPairPhone(e.target.value)}
                  placeholder="Spare number with country code (e.g. 919876543210)"
                  className="w-full h-11 pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={pairing || !data.configured}
                className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50 transition-all shrink-0"
              >
                {pairing ? "Generating..." : "Get 8-Digit Code"}
              </button>
            </form>

            {pairingCode && (
              <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-blue-600 block">
                    Enter in WhatsApp → Linked Devices → Link with phone number
                  </span>
                  <span className="text-2xl font-black tracking-[0.25em] text-blue-900 dark:text-blue-200 font-mono">
                    {pairingCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(pairingCode);
                    setCopiedCode(true);
                    toast.success("Pairing code copied!");
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-700 text-blue-600"
                >
                  {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            )}
          </div>

          {/* Background Retry Queue Monitor */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Activity className="w-5 h-5 text-indigo-600" />
                <h2 className="text-sm font-black uppercase tracking-wider">Background Retry Queue</h2>
              </div>
              <button
                type="button"
                onClick={handleFlushQueue}
                disabled={flushing || !data.queue?.pending}
                className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 text-[11px] font-black uppercase tracking-wider disabled:opacity-50 transition-all"
              >
                {flushing ? "Retrying..." : "Flush Pending"}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50">
                <span className="text-[10px] font-black uppercase text-amber-600 block">Pending</span>
                <span className="text-xl font-black text-slate-900 dark:text-white">{data.queue?.pending ?? 0}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50">
                <span className="text-[10px] font-black uppercase text-emerald-600 block">Retried &amp; Sent</span>
                <span className="text-xl font-black text-slate-900 dark:text-white">{data.queue?.sent ?? 0}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/50">
                <span className="text-[10px] font-black uppercase text-rose-600 block">Failed</span>
                <span className="text-xl font-black text-slate-900 dark:text-white">{data.queue?.failed ?? 0}</span>
              </div>
            </div>

            {data.queue?.recent && data.queue.recent.length > 0 && (
              <div className="space-y-2 pt-2">
                {data.queue.recent.map((q) => (
                  <div
                    key={q._id}
                    className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <span className="font-black">{q.buyerName}</span>{" "}
                      <span className="text-slate-400 font-mono">({q.phone})</span>
                      <span className="block text-[10px] text-slate-500">
                        {q.eventType} {q.orderId ? `• #${q.orderId}` : ""}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                        q.status === "SENT"
                          ? "bg-emerald-100 text-emerald-700"
                          : q.status === "FAILED"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {q.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Test Sender + Active Lifecycle Coverage */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5">
              <Send className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-black uppercase tracking-wider">Send Test Message</h2>
            </div>

            <form onSubmit={handleSendTest} className="space-y-3">
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Recipient Phone
                </label>
                <input
                  type="text"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="919876543210"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Message
                </label>
                <textarea
                  rows={4}
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={sendingTest || !data.configured}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50 transition-all flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>{sendingTest ? "Sending..." : "Send Test WhatsApp"}</span>
              </button>
            </form>

            {lastSentResult && (
              <div
                className={`p-3 rounded-xl text-xs font-bold ${
                  lastSentResult.success
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-rose-50 text-rose-700 border border-rose-200"
                }`}
              >
                {lastSentResult.text}
              </div>
            )}
          </div>

          {/* Automated Events Coverage */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <Zap className="w-5 h-5 text-amber-500" />
              <h2 className="text-sm font-black uppercase tracking-wider">Automated Alerts Scope</h2>
            </div>
            <div className="space-y-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              {[
                "Order Placed Confirmation",
                "Refund Approved & Refund Rejected",
                "Refund Paid (with Payer Name & UTR)",
                "Order Cancelled / Invalidated",
                "Day 15, 20 & 25 Pending Form Reminders",
              ].map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-400">
                <Clock className="w-4 h-4 shrink-0" />
                <span>OTPs remain Email-only • Existing Email service 100% live</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
