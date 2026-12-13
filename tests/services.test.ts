import { it, expect, vi, afterEach } from "vitest";
import {
  cacheReport,
  cachedReport,
  getSettings,
  saveSettings,
  clearExpired,
} from "../src/storage/settings";
import { scoreReviews } from "../src/core/scoring";
import { endpoint, summarize } from "../src/core/llmSummary";
import { sample } from "./fixtures";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const config = {
  enabled: true,
  baseUrl: "http://localhost:11434",
  apiKey: "",
  model: "local",
};
const reviews = [sample({ skuId: "883002", rating: 2, text: "Сломался" })];
it("settings and six hour cache with separate keys", async () => {
  vi.useFakeTimers();
  const store: Record<string, unknown> = {};
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async () => store,
        set: async (x: object) => Object.assign(store, x),
        remove: async (keys: string[] | string) => {
          for (const k of [keys].flat()) delete store[k];
        },
      },
    },
  });
  expect((await getSettings()).llm.enabled).toBe(false);
  await saveSettings({ enabled: true, llm: config });
  const report = scoreReviews(reviews, "883002", 4.8);
  await cacheReport("ozon", report);
  expect(await cachedReport("wb", "883002")).toBeNull();
  vi.advanceTimersByTime(21600000 - 1);
  expect(await cachedReport("ozon", "883002")).toEqual(report);
  vi.advanceTimersByTime(1);
  await clearExpired();
  expect(Object.keys(store)).toEqual(["settings"]);
  expect((await getSettings()).llm).toEqual(config);
});
it.each([
  "http://127.0.0.1:1234/v1",
  "http://localhost:11434",
  "https://example.org/v1/chat/completions/",
])("endpoint %s", (base) =>
  expect(endpoint(base).url.pathname).toBe("/v1/chat/completions"),
);
it("rejects remote plain HTTP", () =>
  expect(() => endpoint("http://example.org")).toThrow("HTTPS"));
it("local completion without credentials", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ choices: [{ message: { content: "  Брак  " } }] }),
    );
  vi.stubGlobal("fetch", fetch);
  expect(await summarize(config, reviews)).toBe("Брак");
  expect(fetch.mock.calls[0]?.[1].headers.Authorization).toBeUndefined();
});
it("cloud auth and invalid response", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ choices: [] }));
  vi.stubGlobal("fetch", fetch);
  await expect(
    summarize(
      { ...config, apiKey: "key", baseUrl: "https://example.org" },
      reviews,
    ),
  ).rejects.toThrow("Нет текста");
  expect(fetch.mock.calls[0]?.[1].headers.Authorization).toBe("Bearer key");
});
it("timeout", async () => {
  vi.stubGlobal(
    "fetch",
    (_url: URL, { signal }: RequestInit) =>
      new Promise((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(signal.reason)),
      ),
  );
  await expect(summarize(config, reviews, 10)).rejects.toThrow("Истекло");
});

it("удаляет старые отчёты с пустыми или небезопасными фото", async () => {
  const store: Record<string, unknown> = {};
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async () => store,
        remove: async (keys: string | string[]) => {
          for (const key of [keys].flat()) delete store[key];
        },
      },
    },
  });
  for (const [sku, photos] of [
    ["10", []],
    ["12", []],
    ["11", [{ thumb: "javascript:bad", full: "https://cdn.test/a" }]],
  ] as const) {
    const report = scoreReviews(
      [sample({ skuId: sku, hasPhotos: true, photos: [...photos] })],
      sku,
      5,
    );
    store["wb:" + sku] = {
      photoVersion: sku === "12" ? 2 : undefined,
      expires: Date.now() + 60000,
      report,
    };
  }
  expect(await cachedReport("wb", "10")).toBeNull();
  await clearExpired();
  expect(store).toEqual({});
});
