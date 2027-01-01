"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import {
  Search,
  ShoppingBag,
  Sparkles,
  Zap,
  ChevronLeft,
  ChevronRight,
  X,
  Lock,
  LogIn,
  UserPlus,
} from "lucide-react";
import { trackEvent } from "@/lib/gtag";
import {
  generateFlipkartProofBlob,
  generateFlipkartProofDataUrl,
} from "@/lib/reviewProofCanvas";
import type {
  FlipkartReview,
  LocalSearchHistoryItem,
} from "@/modules/review-finder/types";
import {
  extractUrlFromText,
  parseFlipkartDateMs,
} from "@/modules/review-finder/urlParser";
import { SearchBar } from "./SearchBar";
import { ProductStatsCard } from "./ProductStatsCard";
import { FilterToolbar } from "./FilterToolbar";
import { ReviewCard } from "./ReviewCard";
import { DeepScanPanel } from "./DeepScanPanel";
import { ProofPreviewModal } from "./ProofPreviewModal";
import { AutofillOrderModal } from "./AutofillOrderModal";

const HISTORY_STORAGE_KEY = "aspiremint_review_finder_history_v1";

function toMonthKey(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function ReviewFinderShell() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session } = useSession();
  const isGuest = !session?.user;

  const initialUrl = searchParams.get("url") || "";

  const [inputUrl, setInputUrl] = useState(initialUrl);
  const [isScanning, setIsScanning] = useState(false);
  const [statusLog, setStatusLog] = useState("");
  const [scanDurationMs, setScanDurationMs] = useState<number | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [reviews, setReviews] = useState<FlipkartReview[]>([]);
  const [totalReviewsCount, setTotalReviewsCount] = useState(0);
  const [scannedSlots, setScannedSlots] = useState(0);
  const [primaryPid, setPrimaryPid] = useState("");
  const [variantPids, setVariantPids] = useState<string[]>([]);
  const [tailBounds, setTailBounds] = useState<Record<string, number>>({});
  const [productMeta, setProductMeta] = useState<{
    title?: string;
    imageUrl?: string;
    price?: number;
    mrp?: number;
    discount?: string;
    rating?: number;
    fAssured?: boolean;
  } | null>(null);

  const [searchHistory, setSearchHistory] = useState<LocalSearchHistoryItem[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [ratingFilter, setRatingFilter] = useState<string>("ALL");
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [namedBuyersOnly, setNamedBuyersOnly] = useState(false);
  const [deepScanOnly, setDeepScanOnly] = useState(false);
  const [guestCapped, setGuestCapped] = useState(false);
  const [sortBy, setSortBy] = useState<
    "default" | "recent" | "oldest" | "rating-high" | "rating-low" | "helpful"
  >("recent");

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Lightbox / Proof Preview / Download state
  const [activePhoto, setActivePhoto] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewReview, setPreviewReview] = useState<FlipkartReview | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isGeneratingPreview, setIsGeneratingPreview] = useState(false);

  // Deep Scan State
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [isDeepScanning, setIsDeepScanning] = useState(false);
  const [deepScanProgress, setDeepScanProgress] = useState<{
    probed: number;
    totalProbes: number;
    foundCount: number;
    currentRef?: string;
    durationMs?: number;
  } | null>(null);

  // Autofill Modal State
  const [showAutofillModal, setShowAutofillModal] = useState(false);
  const [selectedReviewForAutofill, setSelectedReviewForAutofill] =
    useState<FlipkartReview | null>(null);
  const [userOrders, setUserOrders] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [orderSearchQuery, setOrderSearchQuery] = useState("");
  const [attachingOrderId, setAttachingOrderId] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const deepAbortRef = useRef<AbortController | null>(null);
  const deepSectionRef = useRef<HTMLDivElement | null>(null);
  const reviewsMapRef = useRef<Map<string, FlipkartReview>>(new Map());
  const isStoppedRef = useRef(false);
  const scanStartTimeRef = useRef<number>(0);

  useEffect(() => {
    try {
      const savedHist = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (savedHist) {
        const parsed = JSON.parse(savedHist);
        if (Array.isArray(parsed)) setSearchHistory(parsed);
      }
    } catch {}

    return () => {
      isStoppedRef.current = true;
      if (eventSourceRef.current) {
        eventSourceRef.current.onmessage = null;
        eventSourceRef.current.onerror = null;
        eventSourceRef.current.close();
      }
      if (deepAbortRef.current) {
        deepAbortRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (initialUrl && !isScanning && reviews.length === 0) {
      startScan(initialUrl);
    }
  }, [initialUrl]);

  const saveToLocalHistory = (item: LocalSearchHistoryItem) => {
    if (!item.url || !item.pid) return;
    setSearchHistory((prev) => {
      const filtered = prev.filter((x) => x.pid !== item.pid);
      const updated = [item, ...filtered].slice(0, 10);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const clearLocalHistory = () => {
    setSearchHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {}
    toast.success("Private search history cleared.");
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setInputUrl(extractUrlFromText(text));
        toast.success("Link pasted!");
      }
    } catch {
      toast.error("Please paste link directly into the box.");
    }
  };

  const stopScan = () => {
    isStoppedRef.current = true;
    if (eventSourceRef.current) {
      eventSourceRef.current.onmessage = null;
      eventSourceRef.current.onerror = null;
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setIsScanning(false);
    const count = reviewsMapRef.current.size;
    setStatusLog(
      count > 0 ? `Scan stopped. Preserved ${count} reviews.` : "Scan stopped."
    );
    toast("Scanning stopped.", { icon: "⏸️" });
  };

  const stopDeepScan = () => {
    if (deepAbortRef.current) {
      deepAbortRef.current.abort();
      deepAbortRef.current = null;
    }
    setIsDeepScanning(false);
    toast("Deep scan stopped.", { icon: "⏸️" });
  };

  const clearAll = () => {
    isStoppedRef.current = true;
    if (eventSourceRef.current) {
      eventSourceRef.current.onmessage = null;
      eventSourceRef.current.onerror = null;
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (deepAbortRef.current) {
      deepAbortRef.current.abort();
      deepAbortRef.current = null;
    }
    setIsScanning(false);
    setIsDeepScanning(false);
    setInputUrl("");
    setReviews([]);
    reviewsMapRef.current = new Map();
    setTotalReviewsCount(0);
    setProductMeta(null);
    setPrimaryPid("");
    setVariantPids([]);
    setTailBounds({});
    setScannedSlots(0);
    setScanDurationMs(null);
    setFromCache(false);
    setGuestCapped(false);
    setDeepScanProgress(null);
    setSearchQuery("");
    setRatingFilter("ALL");
    setFromMonth("");
    setToMonth("");
    setWithPhotosOnly(false);
    setVerifiedOnly(false);
    setNamedBuyersOnly(false);
    setDeepScanOnly(false);
    setGuestCapped(false);
    setStatusLog("");
    setCurrentPage(1);
    toast.success("Search & reviews cleared.");
  };

  const mergeDeepReviews = (incoming: FlipkartReview[]) => {
    let changed = false;
    for (const rev of incoming) {
      const tagged: FlipkartReview = { ...rev, fromDeepScan: true };
      if (reviewsMapRef.current.has(rev.id)) {
        const ex = reviewsMapRef.current.get(rev.id)!;
        if (!ex.ref && rev.ref) {
          reviewsMapRef.current.set(rev.id, {
            ...ex,
            permalink: rev.permalink,
            ref: rev.ref,
            pid: rev.pid,
            index: rev.index,
            dislikes: rev.dislikes ?? ex.dislikes,
          });
          changed = true;
        }
        continue;
      }

      let matchedId: string | null = null;
      for (const [k, ex] of reviewsMapRef.current.entries()) {
        if (
          !ex.ref &&
          ex.name &&
          rev.name &&
          ex.name.toLowerCase() === rev.name.toLowerCase() &&
          (ex.title || "").toLowerCase() === (rev.title || "").toLowerCase() &&
          (ex.text || "").slice(0, 40).toLowerCase() ===
            (rev.text || "").slice(0, 40).toLowerCase()
        ) {
          matchedId = k;
          break;
        }
      }

      if (matchedId) {
        const ex = reviewsMapRef.current.get(matchedId)!;
        reviewsMapRef.current.set(matchedId, {
          ...ex,
          permalink: rev.permalink,
          ref: rev.ref,
          pid: rev.pid,
          index: rev.index,
          dislikes: rev.dislikes ?? ex.dislikes,
        });
        changed = true;
      } else {
        reviewsMapRef.current.set(rev.id, tagged);
        changed = true;
      }
    }
    if (changed) {
      setReviews(Array.from(reviewsMapRef.current.values()));
    }
  };

  const startScan = (urlToScan?: string, forceFresh: boolean = false) => {
    const rawTarget = extractUrlFromText(urlToScan || inputUrl);
    if (!rawTarget) {
      toast.error("Please enter a Flipkart product link!");
      return;
    }

    if (
      !rawTarget.includes("flipkart.com") &&
      !rawTarget.includes("fkrt.it") &&
      !rawTarget.includes("fkrt.cc") &&
      !rawTarget.includes("shopsy.in")
    ) {
      toast.error("Please enter a valid Flipkart or Shopsy link.");
      return;
    }

    setInputUrl(rawTarget);
    trackEvent("scan_reviews", {
      event_category: "ReviewFinder",
      event_label: rawTarget.split("?")[0],
    });

    if (eventSourceRef.current) {
      eventSourceRef.current.onmessage = null;
      eventSourceRef.current.onerror = null;
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (deepAbortRef.current) {
      deepAbortRef.current.abort();
      deepAbortRef.current = null;
    }
    isStoppedRef.current = false;

    setReviews([]);
    reviewsMapRef.current = new Map();
    setTotalReviewsCount(0);
    setProductMeta(null);
    setPrimaryPid("");
    setVariantPids([]);
    setTailBounds({});
    setScannedSlots(0);
    setScanDurationMs(null);
    setFromCache(false);
    setGuestCapped(false);
    setDeepScanProgress(null);
    setIsDeepScanning(false);
    setIsScanning(true);
    setStatusLog("Connecting to Flipkart catalog...");
    setCurrentPage(1);
    setFromMonth("");
    setToMonth("");
    scanStartTimeRef.current = Date.now();

    const sanitizedTarget = rawTarget.replace(/([?&]pid=)M0B/i, "$1MOB");
    const proxyUrl = `/api/tools/review-stream?url=${encodeURIComponent(
      sanitizedTarget
    )}${forceFresh ? "&fresh=1" : ""}`;

    let capturedPid = "";
    let capturedMeta: any = null;

    const es = new EventSource(proxyUrl);
    eventSourceRef.current = es;

    es.onmessage = (event) => {
      if (isStoppedRef.current) {
        es.close();
        return;
      }
      try {
        const payload = JSON.parse(event.data);
        switch (payload.type) {
          case "init":
            if (payload.pid) {
              capturedPid = payload.pid;
              setPrimaryPid(payload.pid);
              setVariantPids([payload.pid]);
            }
            break;
          case "log":
            setStatusLog(payload.msg || "Extracting reviews...");
            break;
          case "meta":
            if (payload.total_reviews) setTotalReviewsCount(payload.total_reviews);
            if (payload.fromCache) setFromCache(true);
            if (payload.guestCapped) setGuestCapped(true);
            if (Array.isArray(payload.variantPids) && payload.variantPids.length > 0) {
              setVariantPids(payload.variantPids);
            }
            if (payload.product) {
              const enriched = { ...payload.product };
              if (!enriched.imageUrl && userOrders.length > 0) {
                const matched = userOrders.find(
                  (o) =>
                    (sanitizedTarget && o.productLink && sanitizedTarget.includes(o.productLink)) ||
                    (capturedPid && o.productLink && o.productLink.toUpperCase().includes(capturedPid))
                );
                if (matched?.productImage) enriched.imageUrl = matched.productImage;
              }
              capturedMeta = enriched;
              setProductMeta(enriched);
            }
            break;
          case "progress":
            if (payload.slotsScanned) setScannedSlots(payload.slotsScanned);
            if (payload.total && payload.total > 0) setTotalReviewsCount(payload.total);
            if (payload.loaded) {
              setStatusLog(`Streaming live: ${payload.loaded} reviews loaded...`);
            }
            break;
          case "batch":
            if (Array.isArray(payload.reviews)) {
              payload.reviews.forEach((rev: FlipkartReview) => {
                const key = rev.id || rev.ref || rev.permalink || Math.random().toString();
                if (!reviewsMapRef.current.has(key)) {
                  reviewsMapRef.current.set(key, rev);
                }
              });
              setReviews(Array.from(reviewsMapRef.current.values()));
            }
            break;
          case "done": {
            setIsScanning(false);
            const elapsed = payload.durationMs || Date.now() - scanStartTimeRef.current;
            setScanDurationMs(elapsed);
            if (payload.fromCache) setFromCache(true);
            if (payload.guestCapped) setGuestCapped(true);
            if (payload.slotsScanned !== undefined) setScannedSlots(payload.slotsScanned);
            if (payload.totalReported) setTotalReviewsCount(payload.totalReported);
            if (Array.isArray(payload.variantPids) && payload.variantPids.length > 0) {
              setVariantPids(payload.variantPids);
            }
            if (payload.maxIndexPerPid) {
              setTailBounds((prev) => ({ ...prev, ...payload.maxIndexPerPid }));
            }
            const loadedCount = reviewsMapRef.current.size;
            setStatusLog(
              `Scan complete in ${(elapsed / 1000).toFixed(2)}s! ${loadedCount} reviews loaded.`
            );
            toast.success(`${loadedCount} reviews loaded in ${(elapsed / 1000).toFixed(1)}s!`);

            if (capturedPid) {
              saveToLocalHistory({
                url: sanitizedTarget,
                pid: capturedPid,
                title: capturedMeta?.title || `Flipkart ${capturedPid}`,
                imageUrl: capturedMeta?.imageUrl,
                reviewCount: loadedCount,
                ts: Date.now(),
              });
            }
            es.close();
            break;
          }
          case "error":
            setIsScanning(false);
            setStatusLog(payload.msg || "Could not retrieve reviews");
            toast.error(payload.msg || "Could not retrieve reviews.");
            es.close();
            break;
        }
      } catch {}
    };

    es.onerror = () => {
      es.close();
      if (isStoppedRef.current) return;
      setIsScanning(false);
      if (reviewsMapRef.current.size === 0) {
        setStatusLog("Could not connect. Check the Flipkart link and try again.");
        toast.error("Could not load reviews. Please verify the link.");
      } else {
        setStatusLog(`Scan finished with ${reviewsMapRef.current.size} reviews.`);
      }
    };
  };

  // O(log N) Live Tail Calibration across variant PIDs (logged-in only)
  const handleCalibrateTails = async () => {
    if (isGuest) {
      toast.error("Please log in or register to unlock Hard Scan.");
      return;
    }
    const pids = variantPids.length > 0 ? variantPids : primaryPid ? [primaryPid] : [];
    if (pids.length === 0) return;

    const maxKnownPerPid: Record<string, number> = {};
    for (const r of reviewsMapRef.current.values()) {
      if (r.pid && typeof r.index === "number") {
        maxKnownPerPid[r.pid] = Math.max(maxKnownPerPid[r.pid] || 0, r.index);
      }
    }

    setIsCalibrating(true);
    try {
      const res = await fetch("/api/tools/review-deep-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "calibrate",
          pids,
          maxKnownPerPid,
        }),
      });
      const json = await res.json();
      if (json.success && json.tailBounds) {
        setTailBounds(json.tailBounds);
        toast.success(
          `Calibrated live tails in ${((json.durationMs || 0) / 1000).toFixed(2)}s!`
        );
      } else {
        toast.error("Calibration could not resolve bounds.");
      }
    } catch {
      toast.error("Calibration failed.");
    } finally {
      setIsCalibrating(false);
    }
  };

  // Chunked Deep Scan runner (safe under Vercel 10s AND 60s limits)
  const handleStartDeepScan = async (options: {
    pids: string[];
    startIndex?: number;
    endIndex?: number;
    direction?: "asc" | "desc";
    pidRanges?: Record<string, { start: number; end: number }>;
    autoStop?: boolean;
    label?: string;
  }) => {
    if (isGuest) {
      toast.error("Please log in or register to unlock Hard Scan.");
      return;
    }
    if (options.pids.length === 0) return;
    if (deepAbortRef.current) deepAbortRef.current.abort();

    const controller = new AbortController();
    deepAbortRef.current = controller;

    const direction = options.direction || "asc";
    const startTime = Date.now();
    setIsDeepScanning(true);

    // Split wide per-PID spans into <= 350-index safe slices
    const SLICE_SIZE = 350;
    const perPidFullRanges: Record<string, { start: number; end: number }> = {};
    for (const p of options.pids) {
      if (options.pidRanges?.[p]) {
        perPidFullRanges[p] = options.pidRanges[p];
      } else {
        perPidFullRanges[p] = {
          start: Math.max(1, options.startIndex || 1),
          end: Math.max(options.startIndex || 1, options.endIndex || 1000),
        };
      }
    }

    const maxSpan = Math.max(
      ...Object.values(perPidFullRanges).map((r) => Math.max(1, r.end - r.start + 1))
    );
    const numSlices = Math.ceil(maxSpan / SLICE_SIZE);

    let totalProbedAcrossSlices = 0;
    let totalFoundAcrossSlices = 0;
    const estTotalProbes = Object.values(perPidFullRanges).reduce(
      (acc, r) => acc + Math.max(0, r.end - r.start + 1),
      0
    );

    setDeepScanProgress({
      probed: 0,
      totalProbes: estTotalProbes,
      foundCount: 0,
      currentRef: options.label || "Starting deep scan...",
    });

    try {
      for (let sliceIdx = 0; sliceIdx < numSlices; sliceIdx++) {
        if (controller.signal.aborted) break;

        const slicePidRanges: Record<string, { start: number; end: number }> = {};
        const activeSlicePids: string[] = [];

        for (const p of options.pids) {
          const full = perPidFullRanges[p];
          if (direction === "desc") {
            const sliceEnd = full.end - sliceIdx * SLICE_SIZE;
            const sliceStart = Math.max(full.start, sliceEnd - SLICE_SIZE + 1);
            if (sliceEnd >= full.start) {
              slicePidRanges[p] = { start: sliceStart, end: sliceEnd };
              activeSlicePids.push(p);
            }
          } else {
            const sliceStart = full.start + sliceIdx * SLICE_SIZE;
            const sliceEnd = Math.min(full.end, sliceStart + SLICE_SIZE - 1);
            if (sliceStart <= full.end) {
              slicePidRanges[p] = { start: sliceStart, end: sliceEnd };
              activeSlicePids.push(p);
            }
          }
        }

        if (activeSlicePids.length === 0) break;

        const seenRefs: string[] = [];
        const seenIds: string[] = [];
        const maxKnownPerPid: Record<string, number> = { ...tailBounds };

        for (const r of reviewsMapRef.current.values()) {
          seenIds.push(r.id);
          if (r.ref) seenRefs.push(r.ref);
          if (r.pid && typeof r.index === "number") {
            maxKnownPerPid[r.pid] = Math.max(maxKnownPerPid[r.pid] || 0, r.index);
          }
        }

        const res = await fetch("/api/tools/review-deep-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            action: "scan",
            pids: activeSlicePids,
            pidRanges: slicePidRanges,
            direction,
            seenRefs,
            seenIds,
            maxKnownPerPid,
            autoStopTail: options.autoStop !== false,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Deep scan slice failed (HTTP ${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let sliceProbed = 0;
        let sliceFound = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";

          for (const chunk of lines) {
            const dataLine = chunk
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!dataLine) continue;

            try {
              const payload = JSON.parse(dataLine.slice(6));
              if (payload.type === "batch" && Array.isArray(payload.reviews)) {
                mergeDeepReviews(payload.reviews);
              } else if (payload.type === "progress") {
                sliceProbed = payload.probed || sliceProbed;
                sliceFound = payload.foundCount ?? sliceFound;
                setDeepScanProgress({
                  probed: totalProbedAcrossSlices + sliceProbed,
                  totalProbes: Math.max(
                    estTotalProbes,
                    totalProbedAcrossSlices + sliceProbed
                  ),
                  foundCount: totalFoundAcrossSlices + sliceFound,
                  currentRef: payload.currentRef,
                });
              } else if (payload.type === "done") {
                sliceProbed = payload.probed || sliceProbed;
                sliceFound = payload.foundCount ?? sliceFound;
              }
            } catch {}
          }
        }

        totalProbedAcrossSlices += sliceProbed;
        totalFoundAcrossSlices += sliceFound;
      }

      const elapsed = Date.now() - startTime;
      setDeepScanProgress({
        probed: totalProbedAcrossSlices,
        totalProbes: totalProbedAcrossSlices,
        foundCount: totalFoundAcrossSlices,
        durationMs: elapsed,
      });
      toast.success(
        `Deep scan complete: ${totalFoundAcrossSlices} hidden review(s) recovered in ${(
          elapsed / 1000
        ).toFixed(1)}s!`
      );
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        toast.error(err?.message || "Deep scan failed");
      }
    } finally {
      setIsDeepScanning(false);
      if (deepAbortRef.current === controller) {
        deepAbortRef.current = null;
      }
    }
  };

  // Proof Payload Builder
  const buildProofPayload = useCallback(
    (review: FlipkartReview) => ({
      authorName: review.name || "Verified Customer",
      rating: review.rating || "5",
      reviewTitle: review.title || "Super!",
      reviewText:
        review.text || "Quality meets expectations. Recommended purchase.",
      reviewDate: review.date || "Recent Order",
      helpfulCount: review.helpful ?? 0,
      dislikesCount: review.dislikes ?? 0,
      verified: review.verified !== false,
      images: review.images?.slice(0, 4),
      productTitle: productMeta?.title || "Marketplace Product",
      productImageUrl: productMeta?.imageUrl || "",
      price: productMeta?.price,
      mrp: productMeta?.mrp,
      discount: productMeta?.discount,
      fAssured: productMeta?.fAssured === true,
    }),
    [productMeta]
  );

  const handlePreviewProof = useCallback(
    async (review: FlipkartReview) => {
      setPreviewReview(review);
      setPreviewDataUrl(null);
      setIsGeneratingPreview(true);
      try {
        const url = await generateFlipkartProofDataUrl(buildProofPayload(review));
        setPreviewDataUrl(url);
      } catch {
        toast.error("Preview generation failed.");
      } finally {
        setIsGeneratingPreview(false);
      }
    },
    [buildProofPayload]
  );

  const handleDownloadScreenshot = useCallback(
    async (permalink: string, id: string) => {
      setDownloadingId(id);
      const toastId = toast.loading("Generating AspireMint Review SS...");
      try {
        trackEvent("download_screenshot", {
          event_category: "ReviewFinder",
          review_id: id,
        });
        const review = reviewsMapRef.current.get(id);
        if (!review) throw new Error("Review not found");

        try {
          const proofBlob = await generateFlipkartProofBlob(
            buildProofPayload(review)
          );
          const blobUrl = window.URL.createObjectURL(proofBlob);
          const a = document.createElement("a");
          a.style.display = "none";
          a.href = blobUrl;
          a.download = `aspiremint-review-${(review.name || id)
            .replace(/[^a-zA-Z0-9]/g, "_")
            .slice(0, 24)}.png`;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            if (document.body.contains(a)) document.body.removeChild(a);
            window.URL.revokeObjectURL(blobUrl);
          }, 15000);
          toast.success("Review SS downloaded!", { id: toastId });
          setDownloadingId(null);
          return;
        } catch (canvasErr) {
          console.warn("Canvas proof failed, falling back to Edge:", canvasErr);
        }

        const res = await fetch("/api/tools/review-screenshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            download: true,
            url: permalink,
            name: review.name || "Verified Customer",
            rating: String(review.rating || "5"),
            title: review.title || "Super!",
            text: review.text || "Quality meets expectations.",
            date: review.date || "Recent Order",
            helpful: String(review.helpful ?? 0),
            dislikes: String(review.dislikes ?? 0),
            verified: review.verified !== false,
            fAssured: productMeta?.fAssured === true,
            productTitle: productMeta?.title || "",
            productImage: productMeta?.imageUrl || "",
            price: productMeta?.price ? String(productMeta.price) : "",
            mrp: productMeta?.mrp ? String(productMeta.mrp) : "",
            discount: productMeta?.discount || "",
            images: review.images?.slice(0, 4) || [],
          }),
        });
        if (!res.ok) throw new Error("Screenshot server fallback failed");
        const blob = await res.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `aspiremint-review-${id.slice(0, 10)}.png`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (document.body.contains(a)) document.body.removeChild(a);
          window.URL.revokeObjectURL(blobUrl);
        }, 15000);
        toast.success("Review SS downloaded!", { id: toastId });
      } catch (err: any) {
        toast.error(err?.message || "Failed to download screenshot", { id: toastId });
      } finally {
        setDownloadingId(null);
      }
    },
    [buildProofPayload, productMeta]
  );

  const handleCopyLink = useCallback(async (permalink: string, id: string) => {
    if (!permalink) {
      toast.error("Permalink not available.");
      return;
    }
    try {
      await navigator.clipboard.writeText(permalink);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2500);
      trackEvent("copy_permalink", { event_category: "ReviewFinder", review_id: id });
      toast.success("Review link copied!");
    } catch {
      toast.error("Failed to copy link.");
    }
  }, []);

  const handleOpenAutofillModal = useCallback(
    async (review: FlipkartReview) => {
      setSelectedReviewForAutofill(review);
      setShowAutofillModal(true);
      if (userOrders.length === 0) {
        setLoadingOrders(true);
        try {
          const res = await fetch("/api/orders");
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            setUserOrders(json.data);
          }
        } catch {
          toast.error("Could not fetch orders list");
        } finally {
          setLoadingOrders(false);
        }
      }
    },
    [userOrders.length]
  );

  const handleSelectOrderForAutofill = async (order: any) => {
    if (!selectedReviewForAutofill) return;
    setAttachingOrderId(order._id);
    const toastId = toast.loading("Generating Review SS & uploading to Cloudinary...");

    try {
      const permalink = selectedReviewForAutofill.permalink || "";
      let screenshotUrl = "";
      let directCanvasDataUrl = "";

      try {
        directCanvasDataUrl = await generateFlipkartProofDataUrl(
          buildProofPayload(selectedReviewForAutofill)
        );
      } catch {}

      try {
        const cRes = await fetch("/api/tools/review-cloudinary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: permalink,
            orderId: order.userOrderId || order._id,
            imageDataUrl: directCanvasDataUrl || undefined,
            name: selectedReviewForAutofill.name,
            rating: selectedReviewForAutofill.rating,
            title: selectedReviewForAutofill.title,
            text: selectedReviewForAutofill.text,
            date: selectedReviewForAutofill.date,
            attributes: selectedReviewForAutofill.attributes,
            helpful: selectedReviewForAutofill.helpful,
            dislikes: selectedReviewForAutofill.dislikes,
            verified: selectedReviewForAutofill.verified,
            fAssured: productMeta?.fAssured === true,
            images: selectedReviewForAutofill.images?.slice(0, 4),
            productTitle: productMeta?.title,
            productImage: productMeta?.imageUrl,
            price: productMeta?.price,
            mrp: productMeta?.mrp,
            discount: productMeta?.discount,
          }),
        });
        const cData = await cRes.json();
        if (cData.success && cData.secure_url) {
          screenshotUrl = cData.secure_url;
        }
      } catch {}

      if (!screenshotUrl) {
        screenshotUrl = `${window.location.origin}/api/tools/review-screenshot?url=${encodeURIComponent(
          permalink
        )}`;
      }

      const storageKey = `refund_form_${order._id}`;
      let existingDraft: any = {};
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) existingDraft = JSON.parse(saved);
      } catch {}

      localStorage.setItem(
        storageKey,
        JSON.stringify({
          ...existingDraft,
          reviewScreenshot: screenshotUrl,
          reviewLink: permalink,
          autofilledAt: new Date().toISOString(),
          autofilledAuthor: selectedReviewForAutofill.name,
          autofilledRating: selectedReviewForAutofill.rating,
        })
      );
      localStorage.setItem(
        `review_finder_autofill_${order._id}`,
        JSON.stringify({
          reviewScreenshot: screenshotUrl,
          reviewLink: permalink,
          author: selectedReviewForAutofill.name,
          rating: selectedReviewForAutofill.rating,
        })
      );

      toast.success(`Proof attached to Order #${order.userOrderId}!`, { id: toastId });
      setShowAutofillModal(false);
      router.push(`/app/refunds/fill/${order._id}?autofill=1`);
    } catch (err: any) {
      toast.error("Failed to attach proof: " + err.message, { id: toastId });
      setAttachingOrderId(null);
    }
  };

  const filteredOrders = useMemo(() => {
    if (!Array.isArray(userOrders)) return [];
    const allowedStatuses = [
      "REFUND_FORM_PENDING",
      "CANCELLED",
      "CANCELED",
      "REFUND_REJECTED",
      "REJECTED",
    ];
    let list = userOrders.filter((o) => {
      const st = (o.status || "").toUpperCase();
      return allowedStatuses.includes(st) && st !== "UNDER_VERIFICATION";
    });
    if (orderSearchQuery.trim()) {
      const q = orderSearchQuery.toLowerCase().trim();
      list = list.filter(
        (o) =>
          o.userOrderId?.toLowerCase().includes(q) ||
          o.brandName?.toLowerCase().includes(q) ||
          o.reviewName?.toLowerCase().includes(q) ||
          o.productCode?.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      const aMatches =
        (inputUrl && a.productLink && inputUrl.includes(a.productLink)) ||
        (a.productLink && inputUrl.includes(a.productLink));
      const bMatches =
        (inputUrl && b.productLink && inputUrl.includes(b.productLink)) ||
        (b.productLink && inputUrl.includes(b.productLink));
      if (aMatches && !bMatches) return -1;
      if (!aMatches && bMatches) return 1;
      if (a.status === "REFUND_FORM_PENDING" && b.status !== "REFUND_FORM_PENDING") return -1;
      if (a.status !== "REFUND_FORM_PENDING" && b.status === "REFUND_FORM_PENDING") return 1;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
    return list;
  }, [userOrders, orderSearchQuery, inputUrl]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const r of reviews) {
      const mk = toMonthKey(parseFlipkartDateMs(r.date, r.timestamp));
      if (mk) months.add(mk);
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [reviews]);

  const stats = useMemo(() => {
    let verifiedCount = 0;
    let photoCount = 0;
    let hiddenCount = 0;
    let namedCount = 0;
    const seenRefSet = new Set<string>();
    for (const r of reviews) {
      if (r.verified) verifiedCount++;
      if (Array.isArray(r.images) && r.images.length > 0) photoCount++;
      if (r.fromDeepScan) hiddenCount++;
      const cleanName = (r.name || "").trim().toLowerCase();
      if (
        cleanName &&
        cleanName !== "flipkart customer" &&
        cleanName !== "verified customer"
      ) {
        namedCount++;
      }
      if (r.ref) seenRefSet.add(r.ref);
    }
    return {
      verifiedCount,
      photoCount,
      hiddenCount,
      namedCount,
      knownRefCount: seenRefSet.size,
    };
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    let list = [...reviews];
    if (ratingFilter !== "ALL") {
      const targetStar = parseInt(ratingFilter, 10);
      list = list.filter((r) => Math.round(Number(r.rating)) === targetStar);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (r) =>
          r.name?.toLowerCase().includes(q) ||
          r.title?.toLowerCase().includes(q) ||
          r.text?.toLowerCase().includes(q) ||
          r.location?.toLowerCase().includes(q) ||
          r.attributes?.toLowerCase().includes(q) ||
          r.ref?.toLowerCase().includes(q) ||
          r.pid?.toLowerCase().includes(q)
      );
    }
    if (fromMonth || toMonth) {
      list = list.filter((r) => {
        const mk = toMonthKey(parseFlipkartDateMs(r.date, r.timestamp));
        if (!mk) return false;
        if (fromMonth && mk < fromMonth) return false;
        if (toMonth && mk > toMonth) return false;
        return true;
      });
    }
    if (withPhotosOnly) list = list.filter((r) => Array.isArray(r.images) && r.images.length > 0);
    if (verifiedOnly) list = list.filter((r) => Boolean(r.verified));
    if (namedBuyersOnly) {
      list = list.filter((r) => {
        const cleanName = (r.name || "").trim().toLowerCase();
        return (
          Boolean(cleanName) &&
          cleanName !== "flipkart customer" &&
          cleanName !== "verified customer"
        );
      });
    }
    if (deepScanOnly) list = list.filter((r) => Boolean(r.fromDeepScan));

    if (sortBy !== "default") {
      list.sort((a, b) => {
        if (sortBy === "recent") {
          return parseFlipkartDateMs(b.date, b.timestamp) - parseFlipkartDateMs(a.date, a.timestamp);
        }
        if (sortBy === "oldest") {
          return parseFlipkartDateMs(a.date, a.timestamp) - parseFlipkartDateMs(b.date, b.timestamp);
        }
        if (sortBy === "rating-high") return Number(b.rating || 0) - Number(a.rating || 0);
        if (sortBy === "rating-low") return Number(a.rating || 0) - Number(b.rating || 0);
        if (sortBy === "helpful") return Number(b.helpful || 0) - Number(a.helpful || 0);
        return 0;
      });
    }
    return list;
  }, [
    reviews,
    ratingFilter,
    searchQuery,
    fromMonth,
    toMonth,
    withPhotosOnly,
    verifiedOnly,
    namedBuyersOnly,
    deepScanOnly,
    sortBy,
  ]);

  const handleExportCsv = () => {
    if (filteredReviews.length === 0) {
      toast.error("No reviews to export.");
      return;
    }
    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "Ref",
      "PID",
      "Author",
      "Rating",
      "Title",
      "Text",
      "Date",
      "Verified",
      "Helpful",
      "Location",
      "Attributes",
      "Permalink",
      "Source",
    ];
    const rows = filteredReviews.map((r) =>
      [
        r.ref || "",
        r.pid || "",
        r.name || "",
        r.rating || "",
        r.title || "",
        r.text || "",
        r.date || "",
        r.verified ? "Yes" : "No",
        r.helpful ?? 0,
        r.location || "",
        r.attributes || "",
        r.permalink || "",
        r.fromDeepScan ? "DeepScan" : "Visible",
      ]
        .map(esc)
        .join(",")
    );
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aspiremint-reviews-${primaryPid || "export"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success(`Exported ${filteredReviews.length} reviews to CSV!`);
  };

  const resetFilters = () => {
    setSearchQuery("");
    setRatingFilter("ALL");
    setFromMonth("");
    setToMonth("");
    setWithPhotosOnly(false);
    setVerifiedOnly(false);
    setNamedBuyersOnly(false);
    setDeepScanOnly(false);
    setSortBy("recent");
    setCurrentPage(1);
  };

  const jumpToDeepScan = useCallback(() => {
    deepSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / itemsPerPage));
  const paginatedReviews = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredReviews.slice(start, start + itemsPerPage);
  }, [filteredReviews, currentPage, itemsPerPage]);

  return (
    <div className="w-full max-w-7xl mx-auto px-0 sm:px-6 lg:px-8 py-3 sm:py-6 pb-28 md:pb-12 space-y-3.5 sm:space-y-5">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: "AspireMint Flipkart Review Finder",
            url: "https://deals.aspiremint.in/app/review-finder",
            description:
              "High-speed tool to extract Flipkart visible & hidden tail reviews, filter by timeline, and generate AspireMint verified review screenshots.",
            applicationCategory: "ShoppingApplication",
            operatingSystem: "All",
            offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
          }),
        }}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 sm:px-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white uppercase tracking-tight">
              Flipkart Review Finder
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-blue-600/10 text-blue-600 dark:text-blue-400 text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
              <Zap className="w-2.5 h-2.5" />
              v2 Engine
            </span>
          </div>
          <p className="text-[10px] sm:text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mt-0.5">
            Fast review stream, tail calibration &amp; AspireMint Verified Review SS download
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const demoUrl =
              "https://www.flipkart.com/apple-iphone-15-black-128-gb/p/itm6ac6485515ae4?pid=MOBGTAGPTB3VS24W";
            setInputUrl(demoUrl);
            trackEvent("sample_link_click", { event_category: "ReviewFinder" });
            startScan(demoUrl);
          }}
          className="self-start sm:self-auto px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#111827] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <ShoppingBag className="w-3.5 h-3.5 text-blue-500" />
          <span>Try Sample Link</span>
        </button>
      </div>

      {/* Guest VIP Banner */}
      {isGuest && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full relative overflow-hidden rounded-2xl sm:rounded-[26px] bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 p-3 sm:p-5 text-white shadow-lg sm:shadow-xl shadow-emerald-500/10 border border-emerald-400/30"
        >
          <div className="absolute top-0 right-0 -mr-10 -mt-10 w-44 h-44 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 relative z-10">
            <div className="space-y-0.5 sm:space-y-1">
              <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-[10px] font-black uppercase tracking-wider text-emerald-100">
                <Sparkles className="w-3 h-3 text-amber-300" />
                <span>VIP Deals Community</span>
              </div>
              <h3 className="text-xs sm:text-lg font-black tracking-tight leading-snug">
                Get Trending Hot Deals with 100% Cashback on Flipkart &amp; Amazon!
              </h3>
              <p className="hidden sm:block text-xs text-white/85 max-w-xl font-medium leading-relaxed">
                Join 10,000+ smart shoppers in our WhatsApp group for daily free product deals, or register a free account to claim automated refunds.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href="https://bit.ly/GroupLink-Toufik"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackEvent("join_whatsapp_click", {
                    event_category: "Conversion",
                    location: "vip_banner",
                  })
                }
                className="h-8 sm:h-11 px-3 sm:px-5 rounded-xl bg-white text-emerald-700 font-black text-[11px] sm:text-xs uppercase tracking-wider hover:bg-emerald-50 active:scale-95 transition-all flex items-center gap-1.5 shadow-md shadow-black/10 shrink-0"
              >
                <span>Join WhatsApp</span>
              </a>
              <a
                href="/signup"
                className="h-8 sm:h-11 px-3 sm:px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white font-black text-[11px] sm:text-xs uppercase tracking-wider backdrop-blur-sm border border-white/20 active:scale-95 transition-all flex items-center justify-center shrink-0"
              >
                <span>Register</span>
              </a>
            </div>
          </div>
        </motion.div>
      )}

      <SearchBar
        inputUrl={inputUrl}
        setInputUrl={setInputUrl}
        isScanning={isScanning}
        statusLog={statusLog}
        scannedSlots={scannedSlots}
        scanDurationMs={scanDurationMs}
        reviewsCount={reviews.length}
        fromCache={fromCache}
        searchHistory={searchHistory}
        onScan={startScan}
        onStop={stopScan}
        onClearAll={clearAll}
        onPaste={handlePaste}
        onClearHistory={clearLocalHistory}
      />

      {productMeta && (
        <ProductStatsCard
          productMeta={productMeta}
          totalReviewsCount={totalReviewsCount}
          loadedCount={reviews.length}
          showingCount={filteredReviews.length}
          verifiedCount={stats.verifiedCount}
          photoCount={stats.photoCount}
          primaryPid={primaryPid}
          variantPids={variantPids}
          onJumpToDeepScan={jumpToDeepScan}
        />
      )}

      {reviews.length > 0 && (
        <FilterToolbar
          reviews={reviews}
          ratingFilter={ratingFilter}
          setRatingFilter={setRatingFilter}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          fromMonth={fromMonth}
          setFromMonth={setFromMonth}
          toMonth={toMonth}
          setToMonth={setToMonth}
          availableMonths={availableMonths}
          withPhotosOnly={withPhotosOnly}
          setWithPhotosOnly={setWithPhotosOnly}
          verifiedOnly={verifiedOnly}
          setVerifiedOnly={setVerifiedOnly}
          namedBuyersOnly={namedBuyersOnly}
          setNamedBuyersOnly={setNamedBuyersOnly}
          namedCount={stats.namedCount}
          deepScanOnly={deepScanOnly}
          setDeepScanOnly={setDeepScanOnly}
          hiddenCount={stats.hiddenCount}
          sortBy={sortBy}
          setSortBy={setSortBy}
          onResetFilters={resetFilters}
          onExportCsv={handleExportCsv}
          onFilterChanged={() => setCurrentPage(1)}
        />
      )}

      {filteredReviews.length > 0 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1 sm:px-0">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Showing {paginatedReviews.length} of {filteredReviews.length} Reviews
            </span>
          </div>

          <div className="space-y-4">
            {paginatedReviews.map((review, idx) => (
              <ReviewCard
                key={review.id || idx}
                review={review}
                isGuest={isGuest}
                isDownloading={downloadingId === review.id}
                isCopied={copiedId === review.id}
                onCopyLink={handleCopyLink}
                onDownloadProof={handleDownloadScreenshot}
                onPreviewProof={handlePreviewProof}
                onAutofill={handleOpenAutofillModal}
                onOpenPhoto={setActivePhoto}
                onJumpToDeepScan={jumpToDeepScan}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="hidden md:flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Page <span className="text-blue-600">{currentPage}</span> of{" "}
                <span className="text-slate-900 dark:text-white">{totalPages}</span> (
                {filteredReviews.length} Reviews)
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#111827] text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider disabled:opacity-30 transition-all flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum = i + 1;
                    if (totalPages > 5) {
                      if (currentPage > 3 && currentPage < totalPages - 2) {
                        pageNum = currentPage - 2 + i;
                      } else if (currentPage >= totalPages - 2) {
                        pageNum = totalPages - 4 + i;
                      }
                    }
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        className={`h-9 w-9 rounded-xl text-[10px] font-black transition-all cursor-pointer ${
                          currentPage === pageNum
                            ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                            : "bg-slate-100 dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#111827] text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider disabled:opacity-30 transition-all flex items-center gap-1 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {isGuest && !isScanning && (guestCapped || reviews.length >= 150) && (
            <div className="p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-blue-600/10 via-indigo-600/10 to-amber-500/10 border border-blue-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Guest Cap Reached ({reviews.length} Reviews)</span>
                </div>
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Showing up to 150 core reviews{totalReviewsCount > 150 ? ` out of ${totalReviewsCount.toLocaleString()}+` : ""}. Want more reviews &amp; Hard Scan? Please log in or register free!
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/login"
                  className="h-9 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 hover:opacity-90"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Login</span>
                </Link>
                <Link
                  href="/signup"
                  className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Register</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="w-full p-8 sm:p-12 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0E1526] border border-dashed border-slate-200 dark:border-slate-800 text-center flex flex-col items-center justify-center space-y-2.5">
          <div className="h-14 w-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-1">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white uppercase tracking-tight">
            {reviews.length > 0 ? "No Reviews Match Your Filters" : "Ready to Extract Reviews"}
          </h3>
          <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 max-w-sm">
            {reviews.length > 0
              ? "Try resetting rating, month, or search filters."
              : "Paste any Flipkart link above and click 'Scan Reviews'."}
          </p>
        </div>
      )}

      {(variantPids.length > 0 || primaryPid) && (
        <DeepScanPanel
          sectionRef={deepSectionRef}
          isGuest={isGuest}
          primaryPid={primaryPid}
          variantPids={variantPids}
          reviews={reviews}
          knownRefCount={stats.knownRefCount}
          tailBounds={tailBounds}
          isCalibrating={isCalibrating}
          isDeepScanning={isDeepScanning}
          deepScanProgress={deepScanProgress}
          onCalibrateTails={handleCalibrateTails}
          onStartDeepScan={handleStartDeepScan}
          onStopDeepScan={stopDeepScan}
        />
      )}

      {/* Mobile Sticky Bottom Pagination */}
      {totalPages >= 1 && filteredReviews.length > 0 && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-[100] bg-white/90 dark:bg-[#0E1526]/95 backdrop-blur-md border-t border-slate-100 dark:border-slate-800 flex flex-col items-center py-2 px-6 shadow-[0_-4px_12px_rgba(0,0,0,0.03)]">
          <div className="flex items-center gap-3 mb-2">
            <p className="text-[8px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none">
              PAGE <span className="text-slate-900 dark:text-white">{currentPage}</span> OF{" "}
              <span className="text-slate-900 dark:text-white">{totalPages}</span>
            </p>
            <div className="h-1 w-1 rounded-full bg-slate-200 dark:bg-slate-700" />
            <p className="text-[8px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none">
              <span className="text-slate-900 dark:text-white">{filteredReviews.length}</span>{" "}
              REVIEWS
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-900 dark:bg-[#111827] border border-transparent dark:border-slate-700/60 rounded-full p-1 shadow-xl">
            <button
              onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition-all ${
                currentPage === 1 ? "text-slate-700" : "text-white active:scale-95"
              }`}
            >
              <ChevronLeft className="w-4 h-4 stroke-[3]" />
            </button>

            <div className="flex items-center gap-1 px-1">
              {(() => {
                const rangeSize = 3;
                let start = Math.max(1, currentPage - 1);
                let end = Math.min(totalPages, start + rangeSize - 1);
                if (end - start + 1 < rangeSize) {
                  start = Math.max(1, end - rangeSize + 1);
                }
                return Array.from(
                  { length: Math.max(0, end - start + 1) },
                  (_, i) => start + i
                );
              })().map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`relative min-w-[32px] h-8 rounded-full text-[9px] font-black transition-all duration-500 ${
                    currentPage === page ? "text-white" : "text-slate-500"
                  }`}
                >
                  {currentPage === page && (
                    <motion.div
                      layoutId="fixedBottomReviewPill"
                      className="absolute inset-0 bg-blue-600 rounded-full z-0 shadow-lg shadow-blue-600/40"
                    />
                  )}
                  <span className="relative z-10">{page < 10 ? `0${page}` : page}</span>
                </button>
              ))}
            </div>

            <button
              onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage === totalPages}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition-all ${
                currentPage === totalPages ? "text-slate-700" : "text-white active:scale-95"
              }`}
            >
              <ChevronRight className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>
      )}

      {/* Photo Lightbox */}
      <AnimatePresence>
        {activePhoto && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActivePhoto(null)}
              className="absolute inset-0 bg-black/85 backdrop-blur-md"
            />
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative max-w-3xl max-h-[85vh] bg-[#0E1526] rounded-3xl overflow-hidden border border-slate-700 p-2 shadow-2xl z-10"
            >
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                className="absolute top-4 right-4 p-2 rounded-full bg-black/60 text-white hover:bg-black/90 transition-all z-20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={activePhoto}
                alt="Enlarged review photo"
                className="max-h-[80vh] w-auto object-contain rounded-2xl mx-auto"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ProofPreviewModal
        isOpen={Boolean(previewReview)}
        isGenerating={isGeneratingPreview}
        previewDataUrl={previewDataUrl}
        authorName={previewReview?.name}
        isGuest={isGuest}
        onClose={() => {
          setPreviewReview(null);
          setPreviewDataUrl(null);
        }}
        onDownload={() => {
          if (previewReview) {
            handleDownloadScreenshot(previewReview.permalink || "", previewReview.id);
          }
        }}
        onAutofill={
          previewReview
            ? () => {
                const target = previewReview;
                setPreviewReview(null);
                handleOpenAutofillModal(target);
              }
            : undefined
        }
      />

      <AutofillOrderModal
        isOpen={showAutofillModal}
        selectedReview={selectedReviewForAutofill}
        orderSearchQuery={orderSearchQuery}
        setOrderSearchQuery={setOrderSearchQuery}
        loadingOrders={loadingOrders}
        filteredOrders={filteredOrders}
        attachingOrderId={attachingOrderId}
        inputUrl={inputUrl}
        onClose={() => setShowAutofillModal(false)}
        onSelectOrder={handleSelectOrderForAutofill}
        onViewAllOrders={() => router.push("/app/orders")}
      />

      {/* Floating WhatsApp CTA */}
      <a
        href="https://bit.ly/GroupLink-Toufik"
        target="_blank"
        rel="noopener noreferrer"
        onClick={() =>
          trackEvent("join_whatsapp_click", {
            event_category: "Conversion",
            location: "floating_button",
          })
        }
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#25D366] hover:bg-[#20bd5a] text-white shadow-2xl shadow-emerald-500/40 hover:scale-105 active:scale-95 transition-all group cursor-pointer border-2 border-white dark:border-slate-900"
        title="Join AspireMint VIP WhatsApp Community"
      >
        <span className="relative flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
          <span className="relative inline-flex rounded-full h-3 w-3 bg-white"></span>
        </span>
        <span className="text-xs font-black uppercase tracking-wider hidden sm:inline-block">
          Join VIP Deals
        </span>
      </a>
    </div>
  );
}
