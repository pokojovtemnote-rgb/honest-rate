import { it, expect } from "vitest";
import { wbReview } from "../src/adapters/wildberries";
import { imageCandidates } from "../src/adapters/wbPhotos";
import { scoreReviews } from "../src/core/scoring";
import { sample } from "./fixtures";
const examples = [
  {
    id: "ITeKJqn5HK8y0vYihdfv",
    wbUserDetails: { country: "ru", name: "", hasPhoto: false },
    nmId: 143400487,
    text: "Пришел целый муж доволен покупкой рекомендую 👍",
    pros: "",
    cons: "",
    productValuation: 5,
    createdDate: "2026-12-07T10:03:08.488Z",
    photos: [
      {
        key: "5/22549354-350a-4743-b450-28d3d0057a1",
        isBlurred: false,
        isReady: true,
      },
    ],
  },
  {
    id: "BAjIZx56m7huJKWPiT4M",
    wbUserDetails: { country: "ru", name: "Агент", hasPhoto: false },
    nmId: 143400487,
    text: "Пришёл товар в побитой каробке сам аппарат целый без царапин варит хорошо и мягко идёт рекомендую к покупке.",
    pros: "",
    cons: "",
    productValuation: 4,
    createdDate: "2026-12-11T15:29:12.591Z",
    photos: [
      {
        key: "1/ca48385d-c15b-477d-9387-c817efd2e777",
        isBlurred: false,
        isReady: true,
      },
      {
        key: "1/1dd4d859-8121-40c0-abdb-536edecf6d7c",
        isBlurred: false,
        isReady: true,
      },
      {
        key: "6/dfcb4e64-8dee-4286-adbb-9cf7d418856c",
        isBlurred: false,
        isReady: true,
      },
    ],
  },
];
it.each(examples)("фото из feedbacks/v2/312198651, $id", (raw) => {
  const review = wbReview(raw)!;
  const expected = raw.photos.map(({ key }) => {
    const [shard, id] = key.split("/");
    const base =
      "https://mow-feedback-uuid-0" +
      shard +
      "-cdn-0" +
      shard +
      ".geobasket.ru/" +
      id +
      "/";
    return { thumb: base + "ms.webp", full: base + "fs.webp" };
  });
  expect(review.photos).toEqual(expected);
  expect(wbReview(review)?.photos).toEqual(expected);
  for (const p of expected) {
    const urls = imageCandidates(p.thumb, p.full);
    expect(urls.slice(0, 2)).toEqual([p.thumb, p.full]);
    expect(urls.some((u) => u.includes(".wbbasket.ru/"))).toBe(true);
  }
});
it("не показывает незавершённые фото", () => {
  expect(
    wbReview({
      ...examples[0],
      photos: [{ ...examples[0]!.photos[0], isReady: false }],
    }),
  ).toMatchObject({ photos: [], hasPhotos: false });
});
it.each([
  ["огонь,рекомендую всем 🔥🔥🔥🔥🔥🔥🔥🔥", false, true],
  [
    "Отличный кабель, плотный, сразу видно, что прочный. Проверил на быструю зарядку нашей знакомой, заряжать продолжает долго.",
    true,
    false,
  ],
  ["Проверила", false, false],
  ["Не греется", true, false],
  ["Не проверил", true, true],
  ["Плотный, прочный", true, false],
  ["раз два три четыре пять 🔥🔥🔥", true, true],
  ["Огонь, топ за свои деньги, рекомендую всем", true, true],
] as const)("фильтр Ozon — %s", (text, hasPhotos, empty) => {
  const r = sample({
    text,
    marketplace: "ozon",
    hasPhotos,
    photos: hasPhotos
      ? [
          {
            thumb: "https://ir.ozone.ru/a.jpg",
            full: "https://ir.ozone.ru/b.jpg",
          },
        ]
      : [],
  });
  const result = scoreReviews([r], "10", 4.9, Date.parse("2026-03-02"))
    .reviews[0]!;
  expect(result.flags.includes("empty_praise")).toBe(empty);
  if (text.startsWith("раз ")) expect(result.weight).toBe(0.15);
});
