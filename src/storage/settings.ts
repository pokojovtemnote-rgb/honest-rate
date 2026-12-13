import type { ScoreReport, Settings, Review } from "../types/review";
import { obj, str, list, record } from "../core/json";
const photoVersion = 3;
const ttl = 6 * 3600000;
const storage = () => chrome.storage.local;
export async function getSettings(): Promise<Settings> {
  const raw = obj((await storage().get("settings")).settings),
    llm = obj(raw.llm);
  return {
    enabled: raw.enabled !== false,
    llm: {
      enabled: llm.enabled === true,
      model: str(llm.model),
      baseUrl: str(llm.baseUrl),
      apiKey: str(llm.apiKey),
    },
  };
}
export function saveSettings(settings: Settings) {
  return storage().set({ settings });
}
type Site = Review["marketplace"];
function validPhoto(value: unknown) {
  const p = obj(value);
  return [p.thumb, p.full].every((link) => {
    if (
      typeof link !== "string" ||
      !/^https?:\/\//i.test(link) ||
      !URL.canParse(link)
    )
      return false;
    const u = new URL(link);
    return (
      !u.username && !u.password && !/\.(mp4|webm|mov|svg)$/i.test(u.pathname)
    );
  });
}
function usable(
  row: Record<string, unknown>,
  sku: string,
): row is Record<string, unknown> & { report: ScoreReport } {
  const report = row.report;
  return (
    Number(row.expires) > Date.now() &&
    isReport(report, sku) &&
    (row.photoVersion === photoVersion ||
      [...report.reviews, ...report.probes].every(
        (r) => !r.hasPhotos || r.photos.length > 0,
      ))
  );
}
export async function clearExpired() {
  const all = await storage().get(null);
  const keys = Object.keys(all).filter(
    (k) =>
      /^(wb|ozon):/.test(k) &&
      !usable(obj(all[k]), k.slice(k.indexOf(":") + 1)),
  );
  if (keys.length) await storage().remove(keys);
}
export async function cacheReport(site: Site, report: ScoreReport) {
  await clearExpired();
  const key = site + ":" + report.skuId;
  await storage().set({
    [key]: { expires: Date.now() + ttl, photoVersion, report },
  });
}
export function isReport(r: unknown, sku: string): r is ScoreReport {
  return (
    record(r) &&
    r.skuId === sku &&
    Array.isArray(r.probes) &&
    Array.isArray(r.days) &&
    Array.isArray(r.flaws) &&
    Array.isArray(r.reviews) &&
    [...list(r.reviews), ...list(r.probes)].every(
      (x) =>
        record(x) &&
        Array.isArray(x.photos) &&
        x.photos.every(validPhoto) &&
        typeof x.text === "string" &&
        typeof x.rating === "number" &&
        Array.isArray(x.flags) &&
        typeof x.weight === "number",
    ) &&
    typeof r.trustScore === "number" &&
    typeof r.filteredPercent === "number" &&
    ["clean", "mixed", "manipulated"].includes(str(r.verdict)) &&
    [r.originalRating, r.honestRating, r.delta].every(
      (x) => x === null || typeof x === "number",
    )
  );
}
export async function cachedEntry(site: Site, sku: string) {
  const key = site + ":" + sku;
  const row = obj((await storage().get(key))[key]);
  if (usable(row, sku))
    return { report: row.report, at: Number(row.expires) - ttl };
  if (row.expires !== undefined) await storage().remove(key);
  return null;
}
export async function cachedReport(site: Site, sku: string) {
  return (await cachedEntry(site, sku))?.report ?? null;
}
export async function reportKeys() {
  await clearExpired();
  return Object.keys(await storage().get(null)).filter((key) =>
    /^(wb|ozon):/.test(key),
  );
}
export async function clearCache() {
  const keys = await reportKeys();
  if (keys.length) await storage().remove(keys);
}
