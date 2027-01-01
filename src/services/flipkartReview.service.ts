/**
 * Backwards-compatible Facade over @/modules/review-finder/*
 * Edge-compatible so both Node API routes and Edge screenshot routes share one source of truth.
 */
import type {
  AspectFilterInfo,
  FlipkartProductMeta,
  FlipkartReview,
  FlipkartUrlInfo,
  PermalinkProbeResult,
} from "@/modules/review-finder/types";
import {
  parseFlipkartDateMs,
  parseFlipkartRef,
  resolveFlipkartUrl,
} from "@/modules/review-finder/urlParser";
import {
  extractReviewsFromObject,
  fetchFlipkartProductMeta,
  fetchFlipkartReviewPage,
  fetchReviewByPermalinkRef,
} from "@/modules/review-finder/flipkartClient";

export type {
  AspectFilterInfo,
  FlipkartProductMeta,
  FlipkartReview,
  FlipkartUrlInfo,
  PermalinkProbeResult,
};

export { parseFlipkartRef, parseFlipkartDateMs };

export class FlipkartReviewService {
  static resolveUrl(rawUrl: string): Promise<FlipkartUrlInfo | null> {
    return resolveFlipkartUrl(rawUrl);
  }

  static extractReviewsFromObject(obj: any, pid: string): FlipkartReview[] {
    return extractReviewsFromObject(obj, pid);
  }

  static fetchProductMeta(
    pid: string,
    slug: string = "product",
    itm: string = "itm"
  ): Promise<FlipkartProductMeta | null> {
    return fetchFlipkartProductMeta(pid, slug, itm);
  }

  static fetchPage(
    pid: string,
    slug: string,
    itm: string,
    page: number,
    sortOrder: string = "MOST_HELPFUL",
    certifiedBuyer: boolean = false,
    aspectPath?: string
  ) {
    return fetchFlipkartReviewPage(
      pid,
      slug,
      itm,
      page,
      sortOrder,
      certifiedBuyer,
      aspectPath
    );
  }

  static fetchReviewByPermalinkRef(ref: string): Promise<PermalinkProbeResult> {
    return fetchReviewByPermalinkRef(ref);
  }
}
