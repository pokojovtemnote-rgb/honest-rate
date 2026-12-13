// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { wbPage, wbSku, fetchWB } from "../src/adapters/wildberries";
import {
  domReviews,
  ozonSku,
  extractOzon,
  marker,
  receiveOzon,
  startLoading,
  loadMoreOzonReviews,
} from "../src/adapters/ozon";
import { observeUrl } from "../src/adapters/common";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});
it("extracts SKU and SPA changes", async () => {
  expect(wbSku("/catalog/123/detail.aspx?abc")).toBe("123");
  expect(ozonSku("/product/name-x-123/reviews/")).toBe("123");
  const change = vi.fn(),
    stop = observeUrl(change);
  history.pushState({}, "", "/product/421/");
  document.body.append("changed");
  await Promise.resolve();
  expect(change).toHaveBeenCalledOnce();
  stop();
});
it("uses WB v2 and second feedback server", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 404 }))
    .mockResolvedValueOnce(
      Response.json({
        data: {
          products: [
            {
              id: 12,
              root: 89,
              name: "Товар",
              reviewRating: 4.7,
              colors: [{ id: 33 }],
            },
          ],
        },
      }),
    )
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(
      Response.json({
        feedbacks: [
          {
            id: "foo",
            nmId: 33,
            productValuation: 2,
            pros: "Цена",
            cons: "Сломался",
            photos: [{}],
            createdDate: "2026-04-04",
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", fetch);
  expect(await fetchWB(wbPage("12"))).toMatchObject({
    imtId: "89",
    marketplaceRating: 4.7,
    variants: [{ skuId: "33" }],
    reviews: [
      {
        id: "foo",
        skuId: "33",
        rating: 2,
        hasPhotos: true,
        cons: "Сломался",
        pros: "Цена",
      },
    ],
  });
  expect(fetch.mock.calls.map((c) => c[0])).toEqual([
    expect.stringContaining("/cards/v4"),
    expect.stringContaining("/cards/v2"),
    "https://feedbacks2.wb.ru/feedbacks/v2/89",
    "https://feedbacks1.wb.ru/feedbacks/v2/89",
  ]);
});
it("falls back to page then v2", async () => {
  document.body.innerHTML =
    '<div data-imt-id="432"></div><script type="application/ld+json">{"@type":"Product","aggregateRating":{"ratingValue":"4,8"}}</script>';
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.includes("feedbacks/v2")
        ? Response.json({ feedbacks: [] })
        : new Response("", { status: 404 }),
    ),
  );
  expect(await fetchWB(wbPage("23"))).toMatchObject({
    imtId: "432",
    marketplaceRating: 4.8,
    reviews: [],
  });
});
it("reports missing cards", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("", { status: 404 })),
  );
  await expect(fetchWB(wbPage("47"))).rejects.toThrow("404");
});
it("nested widgets, malformed strings, duplicate delivery, stale packets", () => {
  history.replaceState({}, "", "/product/123/");
  const raw = {
    uuid: "abc",
    product: { sku: 99 },
    publishedAt: 1700000000,
    content: {
      score: 3,
      text: "Не работает",
      positive: "Цена",
      negative: "Брак",
      photos: ["1"],
    },
  };
  const payload = extractOzon({
    widgetStates: {
      webListReviews123: JSON.stringify({
        reviews: [raw, raw, { id: 5, rating: 6 }],
      }),
      bad: "{broken",
    },
    unrelated: [raw],
  });
  expect(payload).toMatchObject([
    {
      id: "abc",
      skuId: "99",
      rating: 3,
      pros: "Цена",
      cons: "Брак",
      hasPhotos: true,
      createdAt: "2023-11-14T22:13:20.000Z",
    },
  ]);
  const rows = new Map();
  const send = (url: string) =>
    receiveOzon(
      new MessageEvent("message", {
        source: window,
        origin: location.origin,
        data: { source: marker, url, payload },
      }),
      rows,
    );
  expect(send("/product/789/")).toBe(false);
  send(location.href);
  send(location.href);
  expect(rows.size).toBe(1);
});
it("SSR and cancellation / six scroll limit", async () => {
  vi.useFakeTimers();
  document.body.innerHTML =
    '<div data-review-uuid="a" data-sku="88" data-rating="2"><span data-review-text>Хрипит</span></div>';
  expect(domReviews()).toMatchObject([
    { skuId: "88", rating: 2, text: "Хрипит" },
  ]);
  const scroll = vi.fn();
  document.body.firstElementChild!.scrollIntoView = scroll;
  const action = startLoading();
  action.cancel();
  await action.finished;
  expect(scroll).toHaveBeenCalledOnce();
  scroll.mockClear();
  const done = loadMoreOzonReviews(new AbortController().signal, 20);
  await vi.runAllTimersAsync();
  await done;
  expect(scroll).toHaveBeenCalledTimes(6);
});
it("hook preserves original fetch and XHR while forwarding reviews", async () => {
  history.replaceState({}, "", "/product/123/");
  const body = { reviews: [{ id: "review", rating: 2, text: "Хрипит" }] };
  const response = Response.json(body);
  const original = Promise.resolve(response);
  vi.stubGlobal("fetch", () => original);
  class Request extends EventTarget {
    status = 200;
    responseType = "json";
    response = body;
    send() {
      this.dispatchEvent(new Event("loadend"));
    }
  }
  vi.stubGlobal("XMLHttpRequest", Request);
  vi.stubGlobal("defineContentScript", (config: { main: () => void }) =>
    config.main(),
  );
  const post = vi
    .spyOn(window, "postMessage")
    .mockImplementation(() => undefined);
  await import("../entrypoints/ozon-hook.content");
  const request = window.fetch("/test");
  expect(request).toBe(original);
  expect(await (await request).json()).toEqual(body);
  await vi.waitFor(() => expect(post).toHaveBeenCalledOnce());
  const xhr = new Request();
  xhr.send();
  expect(xhr.response).toBe(body);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenCalledWith(
    expect.objectContaining({
      source: marker,
      payload: [expect.objectContaining({ id: "review", text: "Хрипит" })],
    }),
    location.origin,
  );
});
it("does not reassign an old DOM node after SPA navigation", () => {
  const owners = new WeakMap<Element, { sku: string; id: string }>();
  document.body.innerHTML = '<div data-review-id="r1" data-rating="2"></div>';
  expect(domReviews("1", owners)).toHaveLength(1);
  expect(domReviews("2", owners)).toHaveLength(0);
  document.body.firstElementChild!.setAttribute("data-review-id", "r2");
  expect(domReviews("2", owners)[0]?.id).toBe("r2");
});
