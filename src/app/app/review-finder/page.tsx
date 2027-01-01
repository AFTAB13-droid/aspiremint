"use client";

import React, { Suspense } from "react";
import { ReviewFinderShell } from "@/components/review-finder/ReviewFinderShell";

export default function ReviewFinderPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-7xl mx-auto p-6 text-xs font-bold uppercase tracking-widest text-slate-400">
          Loading Review Finder...
        </div>
      }
    >
      <ReviewFinderShell />
    </Suspense>
  );
}
