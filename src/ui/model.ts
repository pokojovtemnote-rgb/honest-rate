import type {
  Review,
  ScoreReport,
  ScoredReview,
  FlagReason,
} from "../types/review";
import { obj, str } from "../core/json";
import { fullText } from "../core/textSimilarity";
export type Site = Review["marketplace"];
export interface Analysis {
  site: Site;
  title: string;
  sku: string;
  source?: string;
  count?: number;
  stats?: import("../adapters/ozonMeta").ProductStats;
  report?: ScoreReport;
  loading?: boolean;
  error?: string;
  at?: number;
  cached?: boolean;
}
export async function request(
  message: Record<string, unknown>,
): Promise<unknown> {
  const result = obj(
    await chrome.runtime.sendMessage(message).catch(() => {
      throw Error("Связь с расширением потеряна. Перезагрузите страницу.");
    }),
  );
  if (!result.ok) throw Error(str(result.error, "Не удалось получить данные"));
  return result.data;
}
export const number = (n: number | null) => (n === null ? "—" : n.toFixed(1));
export const delta = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "−" : "") + number(Math.abs(n));
export function date(text: string) {
  return Number.isFinite(Date.parse(text))
    ? new Date(text).toLocaleDateString("ru-RU", { timeZone: "UTC" })
    : "Дата неизвестна";
}
export function freshness(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000);
  return minutes < 1
    ? "Только что"
    : minutes < 60
      ? minutes + " мин назад"
      : Math.floor(minutes / 60) + " ч назад";
}
export const reasons = {
  wrong_variant: "Чужой артикул",
  empty_praise: "Пустышка",
  burst_anomaly: "Всплеск",
  duplicate_template: "Клон",
};
export const categories = [
  "Чистые",
  "Чужой артикул",
  "Пустышки",
  "Всплески и клоны",
];
export function composition(rows: ScoredReview[]) {
  const counts = [0, 0, 0, 0];
  for (const { flags } of rows) {
    const index = !flags.length
      ? 0
      : flags.includes("wrong_variant")
        ? 1
        : flags.includes("burst_anomaly") ||
            flags.includes("duplicate_template")
          ? 3
          : 2;
    counts[index]!++;
  }
  return counts;
}
export function verdict(r: ScoreReport) {
  const [, other, , burst] = composition(r.reviews);
  if (other && other >= burst! && other / r.reviews.length >= 0.15)
    return "Склеенная карточка";
  return r.verdict === "clean"
    ? "Рейтинг честный"
    : r.verdict === "manipulated" && burst
      ? "Сильная накрутка"
      : "Есть сомнительные";
}
export type Filter = "all" | "low" | "high" | "photos" | FlagReason;
export function selected(rows: ScoredReview[], filter: Filter) {
  return rows.filter(
    (r) =>
      filter === "all" ||
      (filter === "low"
        ? r.rating <= 3
        : filter === "high"
          ? r.rating >= 4
          : filter === "photos"
            ? r.hasPhotos
            : r.flags.includes(filter)),
  );
}
export function quoteSource(rows: ScoredReview[], quote: string) {
  const part = quote.replace(/^…|…$/g, "");
  return rows.find(
    (r) =>
      !r.flags.includes("wrong_variant") &&
      (r.rating >= 4
        ? r.cons?.includes(part)
        : r.rating <= 3 && fullText({ ...r, pros: "" }).includes(part)),
  );
}
