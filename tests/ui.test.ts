import { expect, it } from "vitest";
import {
  composition,
  date,
  delta,
  freshness,
  quoteSource,
  selected,
  verdict,
} from "../src/ui/model";
import { wb, ozon, normal } from "./fixtures";
it("counts overlapping flags once in composition but exposes all reasons", () => {
  expect(composition(ozon.reviews)).toEqual([3, 0, 1, 8]);
  const clones = selected(ozon.reviews, "duplicate_template");
  expect(clones.length).toBeGreaterThan(1);
  expect(selected(clones, "burst_anomaly")).toEqual(clones);
  expect(selected(ozon.reviews, "empty_praise")).toHaveLength(1);
});
it("uses product-specific quotes and separates foreign SKUs", () => {
  expect(selected(wb.reviews, "wrong_variant")).toHaveLength(1);
  const source = quoteSource(wb.reviews, wb.flaws[0]!.quotes[0]!);
  expect(source?.skuId).toBe(wb.skuId);
  expect(source?.rating).toBeLessThan(4);
  expect(quoteSource(wb.reviews, "Чужая цитата")).toBeUndefined();
});
it("filters by experience", () => {
  const rows = normal.reviews;
  expect(selected(rows, "low")).toHaveLength(2);
  expect(selected(rows, "high")).toHaveLength(1);
  expect(selected(rows, "photos")).toHaveLength(1);
});
it("distinguishes mixed products, bursts and normal ratings", () => {
  expect(verdict(wb)).toBe("Склеенная карточка");
  expect(verdict(ozon)).toBe("Сильная накрутка");
  expect(verdict(normal)).toBe("Рейтинг честный");
});
it("formats dates, signs and cache age", () => {
  expect(delta(-1.8)).toBe("−1.8");
  expect(delta(0.1)).toBe("+0.1");
  expect(date("")).toBe("Дата неизвестна");
  expect(date("2026-04-04T23:59:00Z")).toBe("04.04.2026");
  expect(freshness(0, 59999)).toBe("Только что");
  expect(freshness(0, 720000)).toBe("12 мин назад");
  expect(freshness(0, 7200000)).toBe("2 ч назад");
});
