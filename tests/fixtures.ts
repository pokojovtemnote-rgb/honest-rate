import type { Review } from "../src/types/review";
import { scoreReviews } from "../src/core/scoring";
export function sample(fields: Partial<Review>): Review {
  return {
    id: "1",
    marketplace: "wb",
    skuId: "10",
    text: "",
    rating: 5,
    createdAt: "2026-03-01",
    photos: [],
    hasPhotos: false,
    ...fields,
  };
}
export const wb = scoreReviews(
  [
    sample({ text: "Сломался", rating: 1 }),
    sample({ id: "2", skuId: "11", text: "Чужая цитата", rating: 2 }),
  ],
  "10",
  4,
);
export const ozon = scoreReviews(
  [
    ...Array.from({ length: 8 }, (_, i) =>
      sample({
        id: String(i),
        text: "Полностью доволен покупкой и качеством товара",
      }),
    ),
    ...[
      "",
      "Стабильно питает радиоприёмник",
      "Понравилась яркость экрана",
      "Хватает на неделю использования",
    ].map((text, index) => {
      const day = index + 2;
      return sample({
        id: "day" + day,
        createdAt: "2026-03-0" + day,
        text,
        hasPhotos: day !== 2,
      });
    }),
  ],
  "10",
  5,
);
export const normal = scoreReviews(
  [
    sample({ rating: 2 }),
    sample({ id: "2", rating: 3 }),
    sample({ id: "3", rating: 4, hasPhotos: true }),
  ],
  "10",
  3,
);
