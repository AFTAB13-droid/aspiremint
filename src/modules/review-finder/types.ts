export interface FlipkartReview {
  id: string;
  rating: string | number;
  title?: string;
  text?: string;
  name?: string;
  location?: string;
  date?: string;
  timestamp?: number;
  verified?: boolean;
  images?: string[];
  helpful?: number;
  dislikes?: number;
  attributes?: string;
  permalink?: string;
  ref?: string;
  pid?: string;
  index?: number;
  fromDeepScan?: boolean;
}

export interface AspectFilterInfo {
  aid: string;
  name: string;
  url: string;
}

export interface FlipkartProductMeta {
  title: string;
  imageUrl: string;
  price?: number;
  mrp?: number;
  discount?: string;
  rating?: number;
  totalReviews?: number;
  totalRatings?: number;
  fAssured?: boolean;
  lid?: string;
  variantPids?: string[];
  aspectUrls?: AspectFilterInfo[];
  debugError?: string;
}

export interface FlipkartUrlInfo {
  rawUrl: string;
  resolvedUrl: string;
  pid: string;
  slug: string;
  itm: string;
  lid?: string;
  directRef?: string;
}

export interface PermalinkProbeResult {
  status: "found" | "missing" | "ratelimited" | "error";
  review?: FlipkartReview;
  productMeta?: Partial<FlipkartProductMeta>;
}

export interface LocalSearchHistoryItem {
  url: string;
  pid: string;
  title: string;
  imageUrl?: string;
  reviewCount?: number;
  ts: number;
}

export interface TimelineBucket {
  key: string;
  label: string;
  minDays: number;
  maxDays: number;
  pidRanges: Record<string, { start: number; end: number }>;
  totalSpan: number;
  displayRange: string;
}
