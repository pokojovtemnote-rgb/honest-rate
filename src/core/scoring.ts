import { differentVariant } from "../adapters/ozonMeta";
import type {
  Review,
  ScoreReport,
  DayBucket,
  ScoredReview,
} from "../types/review";
import { normalize, fullText, duplicates } from "./textSimilarity";
import { emptyPraise, praiseLength } from "./stopPatterns";
import { clusterFlaws } from "./flaws";
export function median(values: number[]) {
  const a = [...values].sort((a, b) => a - b);
  return (
    (a[Math.floor((a.length - 1) / 2)]! + a[Math.floor(a.length / 2)]!) / 2
  );
}
const round = (x: number) => Math.round(x * 10) / 10;
export function scoreReviews(
  input: Review[],
  skuId: string,
  originalRating: number | null,
  now = Date.now(),
  currentVariant = "",
): ScoreReport {
  const buckets = new Map<string, DayBucket>(),
    texts = new Map<number, string>();
  const natural = input.filter((r) => r.sampleType !== "negative_probe");
  const wrong = (r: Review) =>
    Boolean(
      (r.skuId && r.skuId !== skuId) ||
      (r.marketplace === "ozon" &&
        currentVariant &&
        r.variantLabel &&
        differentVariant(currentVariant, r.variantLabel)),
    );
  const ids = new Set(natural.map((r) => r.id));
  const probes = input
    .filter((r) => {
      if (
        r.sampleType !== "negative_probe" ||
        ids.has(r.id) ||
        wrong(r) ||
        r.rating > 3
      )
        return false;
      ids.add(r.id);
      return true;
    })
    .map<ScoredReview>((r) => ({ ...r, weight: 0, flags: [] }));
  const reviews = natural.map<ScoredReview>((r, i) => {
    const row: ScoredReview = {
      ...r,
      hasPhotos: r.hasPhotos || r.photos.length > 0,
      flags: [],
      weight: 1,
    };
    if (wrong(r)) return { ...row, flags: ["wrong_variant"], weight: 0 };
    const text = normalize(fullText(r));
    const date = r.createdAt.slice(0, 10);
    if (Number.isFinite(Date.parse(r.createdAt))) {
      const day = buckets.get(date) ?? {
        date,
        total: 0,
        fiveStars: 0,
        burst: false,
      };
      day.total++;
      if (r.rating === 5) day.fiveStars++;
      buckets.set(date, day);
    }
    if (r.rating === 5) {
      const length = praiseLength(text);
      if (emptyPraise(text, row.hasPhotos, length)) {
        row.flags.push("empty_praise");
        row.weight = row.hasPhotos && length < 20 ? 0.15 : 0.05;
      }
      if (text.length >= 20) texts.set(i, text);
    }
    if (
      !row.flags.includes("empty_praise") &&
      (text.length >= 100 || (r.pros?.trim() && r.cons?.trim()))
    )
      row.weight *= 1.3;
    if (row.hasPhotos && !row.flags.includes("empty_praise"))
      row.weight *= 1.25;
    if (r.rating <= 3 && text.length >= 40) row.weight *= 1.2;
    if (now - Date.parse(r.createdAt) > 365 * 86400000) row.weight *= 0.75;
    return row;
  });
  const days = [...buckets.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const counts = days.map((d) => d.fiveStars).filter(Boolean);
  if (counts.length >= 4) {
    const m = median(counts),
      mad = median(counts.map((x) => Math.abs(x - m)));
    const limit = Math.max(m * 3.5, m + 3 * Math.max(mad, 1));
    for (const day of days)
      day.burst = day.fiveStars >= 8 && day.fiveStars > limit;
  }
  const clones = duplicates(texts);
  let sum = 0,
    total = 0,
    flagged = 0;
  reviews.forEach((r, i) => {
    if (
      r.weight &&
      r.rating === 5 &&
      buckets.get(r.createdAt.slice(0, 10))?.burst
    ) {
      r.flags.push("burst_anomaly");
      r.weight *= 0.15;
    }
    if (clones.has(i)) {
      r.flags.push("duplicate_template");
      r.weight *= 0.1;
    }
    if (r.flags.length) flagged++;
    sum += r.rating * r.weight;
    total += r.weight;
  });
  const honestRating = total ? round(sum / total) : null;
  const filteredPercent = round((100 * flagged) / (reviews.length || 1));
  const trustScore = reviews.length ? Math.round(100 - filteredPercent) : 0;
  return {
    skuId,
    reviews,
    days,
    originalRating,
    honestRating,
    delta:
      honestRating === null || originalRating === null
        ? null
        : round(honestRating - originalRating),
    filteredPercent,
    trustScore,
    verdict: !reviews.length
      ? "mixed"
      : trustScore >= 85
        ? "clean"
        : trustScore >= 60
          ? "mixed"
          : "manipulated",
    probes,
    flaws: clusterFlaws(
      [...reviews.filter((r) => !r.flags.includes("wrong_variant")), ...probes],
      skuId,
    ),
  };
}
