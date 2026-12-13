import {
  cachedReport,
  cachedEntry,
  cacheReport,
  getSettings,
  clearExpired,
  saveSettings,
} from "../src/storage/settings";
import { obj, str, list } from "../src/core/json";
import { scoreReviews } from "../src/core/scoring";
import { summarize } from "../src/core/llmSummary";
import { fetchWB, wbReview } from "../src/adapters/wildberries";
import { ozonReview } from "../src/adapters/ozon";
import { rating } from "../src/adapters/common";
import type { Settings } from "../src/types/review";
function status(settings: Settings) {
  return {
    enabled: settings.enabled,
    ai: settings.llm.enabled && !!settings.llm.baseUrl && !!settings.llm.model,
  };
}
async function handle(message: unknown) {
  const m = obj(message),
    sku = str(m.skuId);
  if (m.type === "ENABLED") return (await getSettings()).enabled;
  if (m.type === "STATUS") return status(await getSettings());
  if (!/^\d+$/.test(sku)) throw Error("Не удалось определить артикул");
  const settings = await getSettings();
  if (!settings.enabled) throw Error("Расширение отключено");
  const site = m.marketplace === "ozon" ? "ozon" : "wb";
  if (m.type === "GET_ENTRY") return cachedEntry(site, sku);
  if (m.type === "FETCH_WB_DATA")
    return fetchWB(
      {
        skuId: sku,
        title: str(m.title),
        marketplaceRating: rating(m.marketplaceRating),
        imtId: str(m.imtId),
        basket: str(m.basket),
      },
      str(m.interceptedId),
    );
  if (m.type === "SCORE_ROWS" && Array.isArray(m.reviews)) {
    const parse = site === "wb" ? wbReview : ozonReview;
    const previous = m.force === true ? null : await cachedReport(site, sku);
    const rows = new Map(
      [...(previous?.reviews ?? []), ...(previous?.probes ?? [])]
        .map(parse)
        .filter((r) => r !== undefined)
        .map((r) => [r.id, r]),
    );
    for (const value of list(m.reviews)) {
      const row = parse(value);
      if (!row) continue;
      const old = rows.get(row.id);
      if (old) {
        if (
          old.sampleType !== "negative_probe" &&
          row.sampleType === "negative_probe"
        )
          continue;
        row.variantLabel ||= old.variantLabel;
        row.skuId ||= old.skuId;
        row.createdAt ||= old.createdAt;
        row.text ||= old.text;
        row.pros ||= old.pros;
        row.cons ||= old.cons;
        if (row.photos.length < old.photos.length) row.photos = old.photos;
        row.hasPhotos ||= old.hasPhotos || row.photos.length > 0;
      }
      rows.set(row.id, { ...row, marketplace: site });
    }
    const report = scoreReviews(
      [...rows.values()],
      sku,
      rating(m.marketplaceRating, previous?.originalRating),
      Date.now(),
      str(m.variant),
    );
    await cacheReport(site, report).catch(() =>
      console.warn("Не удалось сохранить анализ"),
    );
    return report;
  }
  const report = await cachedReport(site, sku);
  if (m.type === "GET_REPORT") return report;
  if (m.type === "RUN_LLM_SUMMARY") {
    if (!report) throw Error("Сначала обновите анализ товара");
    return summarize(
      settings.llm,
      report.reviews.filter((r) => r.weight > 0),
    );
  }
  throw Error("Неизвестный запрос");
}
export default defineBackground(() => {
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local" || !changes.settings) return;
    const state = status(await getSettings());
    const tabs = await chrome.tabs.query({
      url: ["*://*.wildberries.ru/*", "*://*.ozon.ru/*"],
    });
    for (const tab of tabs)
      if (tab.id !== undefined)
        void chrome.tabs
          .sendMessage(tab.id, { type: "STATUS_CHANGED", ...state })
          .catch(() => undefined);
  });
  void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  chrome.runtime.onInstalled.addListener(async () => {
    if (!(await chrome.storage.local.get("settings")).settings)
      await saveSettings(await getSettings());
    await clearExpired();
  });
  chrome.runtime.onStartup.addListener(() => void clearExpired());
  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return false;
    void handle(message).then(
      (data) => reply({ ok: true, data }),
      (err) =>
        reply({
          ok: false,
          error: err instanceof Error ? err.message : "Ошибка анализа",
        }),
    );
    return true;
  });
});
