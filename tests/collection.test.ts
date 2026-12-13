// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import {
  basketURL,
  cardInfo,
  fetchWB,
  wbPage,
  wbDom,
  wbReview,
  wbSku,
} from "../src/adapters/wildberries";
import { domReviews, extractOzon } from "../src/adapters/ozon";
import { observeUrl } from "../src/adapters/common";
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  vi.useRealTimers();
});
it("ignores a product URL inside search params", () => {
  expect(
    wbSku("https://wildberries.ru/?to=/catalog/499294923/detail.aspx"),
  ).toBe("");
  expect(
    wbSku("https://wildberries.ru/catalog/499294923/detail.aspx?abc"),
  ).toBe("499294923");
});
it("detects history-only route changes within 400ms and stops", () => {
  vi.useFakeTimers();
  const changed = vi.fn(),
    stop = observeUrl(changed);
  history.pushState({}, "", "/catalog/12/detail.aspx");
  vi.advanceTimersByTime(400);
  expect(changed).toHaveBeenCalledOnce();
  stop();
  history.replaceState({}, "", "/");
  vi.advanceTimersByTime(800);
  expect(changed).toHaveBeenCalledOnce();
});
it("basket path and card metadata must match SKU", () => {
  expect(basketURL("499294923")).toBe(
    "https://basket-27.wbbasket.ru/vol4992/part499294/499294923/info/ru/card.json",
  );
  expect(basketURL("499294923", "34")).toContain("basket-34.");
  const card = { nm_id: 42, imt_id: 300, imt_name: "Название" };
  expect(cardInfo(card, "43", true)).toBeUndefined();
  expect(cardInfo(card, "42")).toMatchObject({
    skuId: "42",
    imtId: "300",
    title: "Название",
  });
});
it("falls back through both v4 providers, basket and v1 feedbacks", async () => {
  const fetch = vi.fn(async (url: string) => {
    if (url.includes("card.json"))
      return Response.json({ nm_id: 42, imt_id: 10 });
    if (url.includes("feedbacks1.wb.ru/feedbacks/v1/10"))
      return Response.json({
        data: {
          feedbacks: [
            {
              id: "one",
              productDetails: { nmId: 43 },
              productValuation: 3,
              photo: { id: 123 },
              pros: "Цена",
              cons: "Запах",
            },
          ],
        },
      });
    return url.includes("feedbacks")
      ? Response.json({ feedbacks: [] })
      : new Response("", { status: 403 });
  });
  vi.stubGlobal("fetch", fetch);
  const report = await fetchWB(wbPage("42"));
  expect(report.reviews).toMatchObject([
    { skuId: "43", hasPhotos: true, pros: "Цена", cons: "Запах" },
  ]);
  expect(fetch.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
    "card.wb.ru",
    "card.wb.ru",
    "u-card.wb.ru",
    "basket-01.wbbasket.ru",
    "feedbacks2.wb.ru",
    "feedbacks1.wb.ru",
    "feedbacks2.wb.ru",
    "feedbacks1.wb.ru",
  ]);
});
it("bypasses card lookup for observed imtId", async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      feedbacks: [{ id: "x", nmId: 25, productValuation: 3 }],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  expect((await fetchWB(wbPage("25"), "987")).source).toBe(
    "feedbacks2.wb.ru v2",
  );
  expect(fetch.mock.calls[0]?.[0]).toBe(
    "https://feedbacks2.wb.ru/feedbacks/v2/987",
  );
  expect(wbReview({ id: 4, productValuation: 8 })).toBeUndefined();
});
it("reads WB DOM but never reuses a detached product review", () => {
  document.body.innerHTML =
    '<li class="feedback" data-feedback-id="1" data-nm-id="300"><span class="feedback__rating star5 star-2"></span><p class="feedback__text">Брак</p><time datetime="2026-03-22"></time></li>';
  const owners = new WeakMap<Element, { sku: string; id: string }>();
  expect(wbDom("300", owners)).toMatchObject([
    {
      id: "1",
      skuId: "300",
      rating: 2,
      text: "Брак",
      createdAt: "2026-03-22T00:00:00.000Z",
    },
  ]);
  expect(wbDom("301", owners)).toEqual([]);
});
it("reads Ozon SSR state, per-review product and shop average", () => {
  const state = JSON.stringify({
    reviews: [
      {
        uuid: "aa",
        content: { score: 1, comment: "Сломался", photos: ["photo"] },
        item: { id: 12 },
      },
    ],
  });
  const node = document.createElement("div");
  node.dataset.widget = "webListReviews";
  node.dataset.state = state;
  document.body.append(node);
  expect(domReviews()).toMatchObject([
    { id: "aa", rating: 1, skuId: "12", text: "Сломался", hasPhotos: true },
  ]);
  const score = vi.fn();
  const result = extractOzon(
    {
      widgetStates: {
        webSingleProductScore: JSON.stringify({ score: 4.7 }),
        webListReviews: state,
      },
    },
    score,
  );
  expect(result).toHaveLength(1);
  expect(score).toHaveBeenCalledWith(4.7);
});
