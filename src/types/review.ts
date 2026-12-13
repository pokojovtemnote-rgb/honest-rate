export interface Review {
  id: string;
  marketplace: "wb" | "ozon";
  skuId: string;
  variantLabel?: string;
  sampleType?: "natural" | "negative_probe";
  rating: 1 | 2 | 3 | 4 | 5;
  createdAt: string;
  text: string;
  pros?: string;
  cons?: string;
  photos: Array<{ thumb: string; full: string }>;
  hasPhotos: boolean;
  authorName?: string;
  verifiedPurchase?: boolean;
}
export type FlagReason =
  "wrong_variant" | "empty_praise" | "burst_anomaly" | "duplicate_template";
export interface ScoredReview extends Review {
  flags: FlagReason[];
  weight: number;
}
export interface DayBucket {
  date: string;
  total: number;
  fiveStars: number;
  burst: boolean;
}
export interface FlawCluster {
  category: string;
  count: number;
  percent: number;
  quotes: string[];
}
export interface ScoreReport {
  skuId: string;
  originalRating: number | null;
  honestRating: number | null;
  delta: number | null;
  filteredPercent: number;
  trustScore: number;
  verdict: "clean" | "mixed" | "manipulated";
  reviews: ScoredReview[];
  days: DayBucket[];
  flaws: FlawCluster[];
  probes: ScoredReview[];
}
export interface Settings {
  enabled: boolean;
  llm: { enabled: boolean; baseUrl: string; apiKey: string; model: string };
}
