import { it, expect } from "vitest";
import { scoreReviews } from "../src/core/scoring";
import { jaccard, shingles } from "../src/core/textSimilarity";
import type { Review } from "../src/types/review";
const now = Date.UTC(2026, 1, 1);
function r(p: Partial<Review> = {}): Review {
  return {
    id: "a",
    skuId: "1",
    marketplace: "wb",
    text: "Хорошо держится даже при беге",
    rating: 5,
    createdAt: new Date(now).toISOString(),
    photos: [],
    hasPhotos: false,
    ...p,
  };
}
const score = (...rows: Review[]) => scoreReviews(rows, "1", null, now);
it("empty", () =>
  expect(score()).toMatchObject({
    honestRating: null,
    delta: null,
    trustScore: 0,
    filteredPercent: 0,
    days: [],
  }));
it("variants before duplicate detection", () => {
  const other = r({ skuId: "2" });
  expect(score(other).honestRating).toBeNull();
  expect(score(other, r(), r({ skuId: "", rating: 1 }))).toMatchObject({
    honestRating: 3,
    filteredPercent: 33.3,
    reviews: [
      { weight: 0, flags: ["wrong_variant"] },
      { weight: 1 },
      { weight: 1 },
    ],
  });
});
it.each([
  ["👍", false, true],
  ["Класс", true, true],
  ["Ещё не включал, упаковано хорошо", true, true],
  ["Всё супер, работает уже неделю", false, false],
  ["Спасибо за быструю доставку, звук чистый", false, false],
  ["х".repeat(25), false, false],
] as const)("praise %s", (text, hasPhotos, flag) => {
  expect(score(r({ text, hasPhotos })).reviews[0]?.flags).toEqual(
    flag ? ["empty_praise"] : [],
  );
});
it("multiplies bonuses and freshness", () => {
  const row = r({
    rating: 2,
    text: "я".repeat(40),
    pros: "да",
    cons: "нет",
    hasPhotos: true,
    createdAt: new Date(now - 366 * 86400000).toISOString(),
  });
  expect(score(row).reviews[0]?.weight).toBeCloseTo(1.3 * 1.25 * 1.2 * 0.75);
  expect(score(r({ text: "я".repeat(100) })).reviews[0]?.weight).toBe(1.3);
});
function spikes(counts: number[]) {
  return score(
    ...counts.flatMap((n, i) =>
      Array.from({ length: n }, () =>
        r({
          createdAt: new Date(now - i * 86400000).toISOString(),
          text: "Да",
        }),
      ),
    ),
  );
}
it.each([
  [[1, 1, 1, 8], true],
  [[1, 1, 8], false],
  [[1, 1, 1, 7], false],
  [[4, 4, 4, 14], false],
  [[4, 4, 4, 15], true],
  [[1, 1, 5, 5, 11], false],
] as const)("burst %j", (counts, burst) => {
  const report = spikes([...counts]);
  expect(report.days[0]?.burst).toBe(burst);
  expect(report.reviews.at(-1)?.weight).toBeCloseTo(0.05 * (burst ? 0.15 : 1));
});
it("clones", () => {
  expect(
    jaccard(shingles("очень качественный"), shingles("Очень качественный!")),
  ).toBe(1);
  expect(
    score(r(), r({ text: r().text + "!" }), r({ rating: 4 })).reviews.map(
      (x) => x.weight,
    ),
  ).toEqual([0.1, 0.1, 1]);
});

it.each([
  [3, 85, "clean"],
  [4, 80, "mixed"],
  [8, 60, "mixed"],
  [9, 55, "manipulated"],
] as const)("trust %i", (wrong, trustScore, verdict) => {
  const reviews = Array.from({ length: 20 }, (_, i) =>
    r({ rating: 4, skuId: i < wrong ? "2" : "1" }),
  );
  expect(score(...reviews)).toMatchObject({ trustScore, verdict });
});

it("marks photographed packaging without experience on Ozon", () => {
  const text =
    "Провод пришел быстро, упакован в оригинальной пачке на вид очень хороший, надеюсь, не подведет) рекомендую";
  const row = score(
    r({
      marketplace: "ozon",
      text,
      photos: [{ thumb: "https://cdn.test/a", full: "https://cdn.test/b" }],
    }),
  ).reviews[0]!;
  expect(row.hasPhotos).toBe(true);
  expect(row.flags).toEqual(["empty_praise"]);
});
it.each([
  "Заряжает быстро, работает месяц",
  "Пришло быстро, на вид очень хороший, заряжает быстро, работает месяц",
])("protects actual usage: %s", (text) => {
  expect(score(r({ text, hasPhotos: true })).reviews[0]?.flags).toEqual([]);
});
it("checks multiple shipping markers through 180 characters", () => {
  const prefix = "Пришло быстро выглядит отлично ";
  for (const length of [180, 181]) {
    expect(
      score(
        r({ text: prefix.padEnd(length, "а"), hasPhotos: true }),
      ).reviews[0]?.flags.includes("empty_praise"),
    ).toBe(length === 180);
  }
});
