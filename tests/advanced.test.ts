// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AuditDrawer } from "../src/ui/AuditDrawer";
import { createRoot } from "react-dom/client";
import { sample } from "./fixtures";
import {
  ozonMeta,
  pageStats,
  selectedVariant,
  differentVariant,
} from "../src/adapters/ozonMeta";
import { extractOzon, ozonReview } from "../src/adapters/ozon";
import { reviewPath, channel, pagingClient } from "../src/adapters/pagination";
import { wbReview } from "../src/adapters/wildberries";
import {
  imageCandidates,
  numericPhoto,
  rememberPhoto,
} from "../src/adapters/wbPhotos";
import { PhotoGallery } from "../src/ui/PhotoGallery";
import { chartDays } from "../src/ui/SpikeChart";
import { scoreReviews } from "../src/core/scoring";
import { endpoint } from "../src/core/llmSummary";
import { smartSummary, informativeness } from "../src/core/smartSummary";

describe("Пагинация и состав карточки Ozon", () => {
  const url = "https://www.ozon.ru/product/battery-10/";
  const cursor = "/product/battery-10/reviews/?page=2&cursor=a%2Bb";
  it("сохраняет курсор и счётчики виджетов из строк и объектов", () => {
    const raw = {
      widgetStates: {
        "webListReviews-1": JSON.stringify({
          paging: { nextPage: cursor },
          reviews: [
            {
              id: 7,
              itemId: 10,
              content: {
                score: 4,
                comment: "Работает",
                photos: [{ url: "https://img.test/1" }],
              },
            },
          ],
        }),
        "webReviewProductScore-1": {
          totalScore: 4.9,
          reviewsCount: "116 221",
          scores: [
            { score: 5, count: 108000 },
            { score: 1, count: 0 },
          ],
        },
        webReviewFilters: {
          tabs: [{ title: "Этот вариант товара", counter: "60 404" }],
        },
      },
    };
    expect(ozonMeta(raw)).toEqual({
      nextPage: cursor,
      average: 4.9,
      total: 116221,
      variant: 60404,
      stars: { 5: 108000, 1: 0 },
    });
    expect(extractOzon(raw)).toMatchObject([
      { id: "7", rating: 4, skuId: "10", text: "Работает", hasPhotos: true },
    ]);
    expect(
      ozonMeta({ webListReviews: { paging: { nextButton: { link: cursor } } } })
        .nextPage,
    ).toBe(cursor);
    expect(ozonMeta({ webListReviews: { pageUrl: cursor } }).nextPage).toBe(
      cursor,
    );
    expect(
      reviewPath(
        url,
        "/api/entrypoint-api.bx/page/json/v2?url=" + encodeURIComponent(cursor),
        1,
      ),
    ).toBe(cursor);
    expect(reviewPath(url, "https://evil.test" + cursor, 1)).toBe("");
    expect(reviewPath(url, cursor.replace("-10", "-11"), 1)).toBe("");
    expect(reviewPath(url, "", 2)).toContain(
      "layout_container=reviewshelfpaginator",
    );
    const combined = ozonMeta({
      webListReviews: {
        pageUrl:
          "/product/battery-10/reviews/?page=1&layout_container=reviewshelfpaginator",
        paging: { nextPage: 2 },
      },
    });
    expect(combined.nextPage).toBe(
      "/product/battery-10/reviews/?page=2&layout_container=reviewshelfpaginator",
    );
    const probe = reviewPath(
      url,
      "/api/entrypoint-api.bx/page/json/v2?url=" +
        encodeURIComponent(
          cursor +
            "&layout_container=reviewshelfpaginator&sort=published_at_desc",
        ),
      1,
      true,
    );
    expect(probe).toContain("sort=score_asc");
    expect(probe).toContain("layout_container=reviewshelfpaginator");
    expect(probe).not.toContain("cursor=");
    expect(reviewPath(url, "https://evil.test" + cursor, 1, true)).toBe("");
    expect(reviewPath(url, cursor + "&rating=1%2C2%2C3", 2)).toBe("");
  });
  it("читает текст счётчиков и выбранные характеристики из DOM", () => {
    document.body.innerHTML =
      '<div data-widget="webReviewFilters"><button>Все отзывы (116 221)</button><button>Этот вариант товара 60 404</button></div><div data-widget="webReviewProductScore"><li>5 звёзд — 100 000</li></div><div data-widget="webCharacteristics"><dl><dt>Количество в упаковке</dt><dd>24</dd></dl></div>';
    expect(pageStats()).toEqual({
      total: 116221,
      variant: 60404,
      stars: { 5: 100000 },
    });
    expect(
      differentVariant(selectedVariant("Батарейки АА"), "Батарейки AA 12 шт"),
    ).toBe(true);
    expect(differentVariant("AA и AAA", "AAA")).toBe(false);
    document.body.replaceChildren();
  });
  it("автоматически загружает четыре страницы и отделяет запрос с сортировкой по оценке", async () => {
    history.replaceState({}, "", "/product/battery-10/");
    const paths: string[] = [];
    const send = vi
      .spyOn(window, "postMessage")
      .mockImplementation((packet: unknown) => {
        if (
          !packet ||
          typeof packet !== "object" ||
          !("path" in packet) ||
          !("id" in packet)
        )
          throw Error("Некорректный запрос");
        paths.push(String(packet.path));
        const page = paths.length;
        queueMicrotask(() =>
          window.dispatchEvent(
            new MessageEvent("message", {
              source: window,
              origin: location.origin,
              data: {
                source: channel + "_RESULT",
                id: packet.id,
                payload: [{ id: String(page) }],
                meta: {
                  nextPage: String(packet.path).includes("score_asc")
                    ? "/product/battery-10/reviews/?page=2&cursor=low"
                    : "/product/battery-10/reviews/?page=" + (page + 2),
                },
              },
            }),
          ),
        );
      });
    const received: boolean[] = [];
    const client = pagingClient("10", (_, probe) => received.push(probe));
    const progress = vi.fn();
    client.setCursor(cursor);
    try {
      await client.start(true, progress).finished;
      expect(paths[0]).toBe(cursor);
      expect(received).toEqual([false, false, false, false, true, true]);
      expect(paths[4]).toContain("sort=score_asc");
      expect(paths[4]).toContain("page=1");
      expect(paths[5]).toContain("cursor=low");
      expect(paths[5]).toContain("sort=score_asc");
      await client.start(false, progress).finished;
      expect(paths).toHaveLength(12);
      expect(paths[6]).toContain("page=6");
      expect(paths.slice(6).every((p) => !p.includes("score_asc"))).toBe(true);
    } finally {
      send.mockRestore();
      history.replaceState({}, "", "/");
    }
  });
  it("при блокировке score_asc сохраняет основную выборку и показывает ограничение", async () => {
    history.replaceState({}, "", "/product/battery-10/");
    const paths: string[] = [];
    const send = vi
      .spyOn(window, "postMessage")
      .mockImplementation((packet: unknown) => {
        if (
          !packet ||
          typeof packet !== "object" ||
          !("path" in packet) ||
          !("id" in packet)
        )
          throw Error("Некорректный запрос");
        const path = String(packet.path);
        paths.push(path);
        const data = path.includes("score_asc")
          ? { blocked: true, status: 403 }
          : {
              payload: [
                sample({ id: String(paths.length), marketplace: "ozon" }),
              ],
            };
        queueMicrotask(() =>
          window.dispatchEvent(
            new MessageEvent("message", {
              source: window,
              origin: location.origin,
              data: { source: channel + "_RESULT", id: packet.id, ...data },
            }),
          ),
        );
      });
    const receive = vi.fn();
    const client = pagingClient("10", receive);
    try {
      await client.start(true, vi.fn()).finished;
      await client.start(true, vi.fn()).finished;
      expect(paths).toHaveLength(5);
      expect(paths[4]).toContain("sort=score_asc");
      expect(receive).toHaveBeenCalledTimes(4);
      const report = scoreReviews(
        Array.from({ length: 55 }, (_, i) =>
          sample({ id: String(i), marketplace: "ozon" }),
        ),
        "10",
        4.9,
      );
      const html = renderToStaticMarkup(
        createElement(AuditDrawer, {
          open: true,
          ai: false,
          notice: "",
          progress: 0,
          load: vi.fn(),
          close: vi.fn(),
          refresh: vi.fn(),
          data: { report, title: "Кабель", site: "ozon", sku: "10" },
        }),
      );
      expect(html).toContain(
        "В первых 55 отзывах нет негатива (нажмите «Догрузить» или отсортируйте на Ozon сначала плохие)",
      );
      expect(html).not.toContain(
        "Повторяющихся проблем в отзывах не обнаружено",
      );
    } finally {
      send.mockRestore();
      history.replaceState({}, "", "/");
    }
  });
  it("сравнивает явные признаки варианта, даже если артикул совпал", () => {
    const rows = [
      { context: { sku: 11 } },
      { publishedProduct: { sku: 12 } },
      { itemName: "Батарейки AAA" },
      { attributes: [{ name: "Количество в упаковке", value: 12 }] },
      { sku: 10, itemName: "Батарейки АА 24 шт" },
    ].map((x, i) => ozonReview({ ...x, id: i, rating: 4 })!);
    expect(
      scoreReviews(rows, "10", 4, Date.now(), "Батарейки AA 24 шт").reviews.map(
        (x) => x.flags,
      ),
    ).toEqual([
      ["wrong_variant"],
      ["wrong_variant"],
      ["wrong_variant"],
      ["wrong_variant"],
      [],
    ]);
  });
  it("учитывает целевой негатив только в проблемах, один раз и для нужного товара", () => {
    const good = sample({ rating: 4, text: "Долго держит заряд" });
    const probe = sample({
      id: "2",
      rating: 1,
      text: "Сломался",
      sampleType: "negative_probe",
    });
    const clean = scoreReviews([good], "10", 4);
    const mixed = scoreReviews(
      [
        good,
        probe,
        probe,
        { ...probe, id: "1" },
        { ...probe, id: "3", skuId: "11" },
      ],
      "10",
      4,
    );
    expect(mixed.probes).toHaveLength(1);
    expect(mixed.flaws[0]?.count).toBe(1);
    expect({ ...mixed, flaws: [], probes: [] }).toEqual(clean);
    expect(smartSummary(mixed)).toEqual(smartSummary(clean));
  });
});
describe("Фотографии", () => {
  it("нормализует относительные и прямые ссылки WB", () => {
    const base = "feedback06.wbbasket.ru/vol2274/part227460/227460774/photos/";
    const photos = wbReview({
      id: 1,
      rating: 5,
      photoLinks: [
        {
          fullSize: "//" + base + "fs.webp",
          miniSize: "/vol2274/part227460/227460774/photos/ms.webp",
        },
      ],
    })?.photos;
    expect(photos).toEqual([
      {
        full: "https://" + base + "fs.webp",
        thumb: "https://" + base + "ms.webp",
      },
    ]);
    expect(
      wbReview({ id: 1, rating: 4, photo: [227460774, 227460774] })?.photos,
    ).toEqual(photos);
  });
  it("принимает обнаруженный хост WB и предлагает другой размер и шард", () => {
    const p = numericPhoto("306771799")!;
    expect(p.full).toBe(
      "https://feedback08.wbbasket.ru/vol3067/part306771/306771799/photos/fs.webp",
    );
    const real = p.full.replace("08.", "09.");
    expect(rememberPhoto(real)).toBe("306771799");
    expect(numericPhoto("306771799")?.full).toBe(real);
    expect(imageCandidates(p.thumb, p.full)).toContain(real);
    expect(
      rememberPhoto(real.replace("wbbasket.ru", "example.com")),
    ).toBeUndefined();
  });
  it("открывает весь альбом через +2 и сохраняет его при обновлении строки", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);
    const photos = Array.from({ length: 6 }, (_, i) => ({
      thumb: "https://cdn.test/t" + i,
      full: "https://cdn.test/f" + i,
    }));
    try {
      await act(() => root.render(createElement(PhotoGallery, { photos })));
      const box = container.querySelector("dialog")!;
      box.showModal = () => {
        box.open = true;
      };
      const buttons =
        container.querySelectorAll<HTMLButtonElement>(".gallery > button");
      expect(buttons).toHaveLength(4);
      expect(buttons[3]?.textContent).toBe("+2");
      await act(() => buttons[3]!.click());
      expect(box.textContent).toContain("4 / 6");
      await act(() =>
        root.render(
          createElement(PhotoGallery, { photos: photos.slice(0, 1) }),
        ),
      );
      await act(() => {
        box.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
        );
      });
      expect(box.textContent).toContain("5 / 6");
      const next = box.querySelector<HTMLButtonElement>(
        '[aria-label="Следующее фото"]',
      )!;
      await act(() => next.click());
      expect(box.textContent).toContain("6 / 6");
      await act(() => next.click());
      expect(box.textContent).toContain("1 / 6");
      await act(() => {
        box.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
        );
      });
      expect(box.querySelector("img")?.src).toBe(photos[5]!.full);
      await act(() => {
        box.dispatchEvent(
          new TouchEvent("touchstart", {
            bubbles: true,
            touches: [{ clientX: 160 } as Touch],
          }),
        );
        box.dispatchEvent(
          new TouchEvent("touchend", {
            bubbles: true,
            changedTouches: [{ clientX: 60 } as Touch],
          }),
        );
      });
      expect(box.textContent).toContain("1 / 6");
    } finally {
      await act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});
describe("Качество выборки", () => {
  it.each(["", "Без текста", "Нормальные боты"])(
    "снижает вес коротких пятёрок с фото — %s",
    (text) => {
      const row = scoreReviews(
        [sample({ text, hasPhotos: true })],
        "10",
        5,
        Date.parse("2026-03-02"),
      ).reviews[0]!;
      expect(row.flags).toContain("empty_praise");
      expect(row.weight).toBe(0.15);
    },
  );
  it.each([
    "Товар пришёл быстро. Пока не вставлял, время покажет.",
    "Внешне всё отлично. Посмотрим сколько прослужат.",
    "На вид оригинал. Ещё не проверил, посмотрим как будут работать.",
  ])("первое впечатление — %s", (text) => {
    expect(
      scoreReviews([sample({ text, hasPhotos: true })], "10", 5).reviews[0]
        ?.flags,
    ).toContain("empty_praise");
  });
  it("отличает первое впечатление от замеров", () => {
    const text =
      "Заказ пришел быстро. Батарейки хорошие, на батарее выглядят как оригинал, по внешнему виду придраться не к чему.";
    const [a, b] = scoreReviews(
      [
        sample({ text }),
        sample({
          id: "b",
          text: "Заказ пришел быстро. Замер показал напряжение 1,55 В.",
        }),
      ],
      "10",
      5,
    ).reviews;
    expect(a?.flags).toContain("empty_praise");
    expect(b?.flags).toEqual([]);
  });
  it("строит локальную выжимку по содержательным отзывам текущего артикула", () => {
    const report = scoreReviews(
      [
        sample({
          rating: 4,
          pros: "Чистый звук",
          text: "Быстрая доставка, долго держит заряд.",
          hasPhotos: true,
        }),
        sample({
          id: "2",
          rating: 4,
          pros: "Чистый звук",
          cons: "Хлипкий пластик",
        }),
        sample({ id: "3", rating: 2, text: "Сломался" }),
        sample({ id: "4", skuId: "20", rating: 1, text: "Порвался" }),
        sample({ id: "5", text: "Быстрая доставка, хорошая упаковка!" }),
      ],
      "10",
      4,
    );
    const s = smartSummary(report);
    expect(s.plus).toEqual([
      { label: "Чистый звук", count: 2 },
      { label: "Долгая работа без подзарядки", count: 1 },
    ]);
    expect(s.minus.map((t) => t.label)).toEqual(["Поломки", "Слабая сборка"]);
    expect(s.negativePercent).toBe(33);
    expect(s.verdict).toContain("1 из 3");
    expect(s.verdict).toContain("мало данных");
    expect(informativeness(report.reviews[0]!)).toBeGreaterThan(
      informativeness(report.reviews[2]!),
    );
  });
  it("не приписывает отзывы без артикула выбранной модели", () => {
    const s = smartSummary(
      scoreReviews(
        [
          sample({ rating: 4, pros: "Чистый звук" }),
          sample({ id: "b", skuId: "", rating: 1, cons: "Сломался" }),
        ],
        "10",
        4,
      ),
    );
    expect(s).toMatchObject({
      negativePercent: 0,
      unknown: 1,
      clean: 1,
      minus: [],
    });
  });
  it("сжимает длинный диапазон без потери аномалии", () => {
    const days = ["2026-01-01", "2026-03-07", "2026-07-12"].map((date, i) => ({
      date,
      total: 10,
      fiveStars: [2, 0, 9][i]!,
      burst: i === 2,
    }));
    expect(chartDays(days)).toEqual({ sparse: true, days: [days[0], days[2]] });
  });
  it.each([
    "https://api.groq.com/openai/v1",
    "https://openrouter.ai/api/v1",
    "https://generativelanguage.googleapis.com/v1beta/openai",
  ])("формирует путь %s", (base) => {
    expect(endpoint(base).url.href).toBe(base + "/chat/completions");
  });
});
