import { it, expect } from "vitest";
import { clusterFlaws } from "../src/core/flaws";
import type { Review } from "../src/types/review";
function r(text: string, rating: Review["rating"] = 2): Review {
  return {
    text,
    rating,
    skuId: "x",
    id: "1",
    marketplace: "ozon",
    photos: [],
    hasPhotos: false,
    createdAt: "2026-01-01",
  };
}
it.each([
  "сломался",
  "быстро садится",
  "подделка",
  "хлипкий",
  "маломерит",
  "грязь",
  "микрофон",
  "даблклик",
  "перегрев",
  "не подключается",
  "неполная комплектация",
  "облезло",
])("%s", (text) =>
  expect(clusterFlaws([r(text)], "x")).toMatchObject([
    { count: 1, percent: 100, quotes: [text] },
  ]),
);
it("only cons for 4, excludes other SKU, unique quotes per category", () => {
  expect(
    clusterFlaws(
      [
        r("брак брак"),
        r("брак брак"),
        { ...r("заряд", 4), cons: "Явный брак" },
        r("перегрев", 5),
        { ...r("запах"), skuId: "y" },
        r("дорого"),
      ],
      "x",
    ),
  ).toEqual([
    {
      category: "Брак и поломки",
      count: 3,
      percent: 75,
      quotes: ["Явный брак", "брак брак"],
    },
  ]);
});
it("top four and short excerpts", () => {
  const result = clusterFlaws(
    [r("а".repeat(200) + " сломался аккумулятор, хлипкий, грязь, перегрев")],
    "x",
  );
  expect(result).toHaveLength(4);
  expect(result[0]?.quotes[0]).toContain("сломался");
  expect(result[0]?.quotes[0]?.length).toBeLessThan(150);
});
