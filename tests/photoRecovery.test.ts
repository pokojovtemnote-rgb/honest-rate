// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import {
  captureWbResources,
  collectWbImages,
  wbReview,
} from "../src/adapters/wildberries";
import { ozonReview } from "../src/adapters/ozon";
import {
  imageCandidates,
  rememberPhoto,
  numericPhoto,
} from "../src/adapters/wbPhotos";
import { PhotoGallery } from "../src/ui/PhotoGallery";
const base =
  "https://feedback04.wbbasket.ru/vol1333/part133337/133337123/photos/";
const row = { id: 1, rating: 5 };
it("сохраняет домен, размеры и параметры WB", () => {
  const thumb = base + "ms.webp?a=2",
    full = base + "fs.webp?a=1";
  expect(
    wbReview({
      ...row,
      photoLinks: {
        miniSize: thumb.replace("https:", "http:"),
        fullSize: full.slice(6),
      },
    })?.photos,
  ).toEqual([{ thumb, full }]);
  expect(wbReview({ ...row, photo: 133337123 })?.photos).toEqual([
    { thumb: base + "ms.webp", full: base + "fs.webp" },
  ]);
  const live = base.replace("04.wbbasket.ru", "-17.wbstatic.net");
  rememberPhoto(live + "ms.webp?t=1");
  rememberPhoto(live + "fs.webp?t=2");
  expect(numericPhoto("133337123")).toEqual({
    thumb: live + "ms.webp?t=1",
    full: live + "fs.webp?t=2",
  });
  expect(imageCandidates(thumb, full)[0]).toBe(live + "ms.webp?t=1");
});
it("Ozon сохраняет адреса и пробует резерв в обе стороны", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const thumb = "https://ir.ozone.ru/s3/multimedia-a/wc100/1.jpg?p=1&b=2",
    full = thumb.replace("wc100", "wc1000");
  const photos = ozonReview({
    ...row,
    content: { photos: [{ thumb, full }] },
  })!.photos;
  expect(photos).toEqual([{ thumb, full }]);
  const host = document.createElement("div"),
    root = createRoot(host);
  const grid = () => host.querySelector<HTMLImageElement>("button img")!;
  const box = () => host.querySelector<HTMLImageElement>("dialog img")!;
  const fire = async (img: HTMLImageElement, event: string) =>
    act(() => {
      img.dispatchEvent(new Event(event));
    });
  try {
    const render = async (f: string) =>
      act(() =>
        root.render(
          createElement(PhotoGallery, { photos: [{ thumb, full: f }] }),
        ),
      );
    await render(full);
    expect(grid().referrerPolicy || grid().getAttribute("referrerpolicy")).toBe(
      "no-referrer",
    );
    expect(grid().hasAttribute("crossorigin")).toBe(false);
    expect(grid().src).toBe(thumb);
    await fire(grid(), "error");
    expect(grid().src).toBe(full);
    await fire(grid(), "load");
    expect(grid().dataset.loaded).toBe("true");
    const dialog = host.querySelector("dialog")!;
    dialog.showModal = () => {
      dialog.open = true;
    };
    await act(() => host.querySelector("button")!.click());
    expect(box().src).toBe(full);
    await fire(box(), "error");
    expect(box().src).toBe(thumb);
    await fire(box(), "error");
    expect(box()).toBeNull();
    await fire(grid(), "error");
    expect(grid()).toBeNull();
    await render(full + "&new=1");
    expect(grid().src).toBe(thumb);
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("сопоставляет загруженные фото с ID отзыва и учитывает поздние миниатюры", () => {
  const a = wbReview({ ...row, photo: true })!,
    b = wbReview({ ...row, id: 2, photo: true })!;
  const rows = new Map([
    [a.id, a],
    [b.id, b],
  ]);
  const url =
    "https://feedback-22.wbbasket.ru/vol4000/part400000/400000001/photos/ms.webp";
  const card = document.createElement("article");
  card.dataset.feedbackId = a.id;
  const img = document.createElement("img");
  img.src = url;
  Object.defineProperties(img, {
    complete: { value: true },
    naturalWidth: { value: 90 },
  });
  card.append(img);
  document.body.append(card);
  try {
    expect(collectWbImages(rows).enriched).toBe(true);
    expect(a.photos).toEqual([{ thumb: url, full: url.replace("ms.", "fs.") }]);
    expect(b.photos).toEqual([]);
    expect(numericPhoto("400000002")?.thumb).toBe(url.replace("001/", "002/"));
    const lazy = document.createElement("img");
    lazy.dataset.src = url.replace("001/", "002/");
    card.append(lazy);
    expect(collectWbImages(rows).enriched).toBe(true);
    expect(a.photos).toHaveLength(2);
    expect(collectWbImages(rows).enriched).toBe(false);
  } finally {
    card.remove();
  }
});
it("не принимает ошибку CDN за успешную загрузку и сохраняет непрозрачный ресурс в резерве", () => {
  const photo = numericPhoto("500123123")!;
  const hint = photo.thumb.replace(/feedback\d+/, "feedback31");
  const failed = hint.replace("31.", "32.");
  const loaded = hint.replace("31.", "33.");
  const entry = (name: string, responseStatus: number) => ({
    name,
    responseStatus,
    entryType: "resource",
    duration: 1,
    startTime: 0,
    toJSON: () => ({}),
  });
  captureWbResources([entry(hint, 0), entry(failed, 404)]);
  const candidates = imageCandidates(photo.thumb, photo.full);
  expect(candidates).toContain(hint);
  expect(candidates).not.toContain(failed);
  expect(candidates[0]).toBe(photo.thumb);
  captureWbResources([entry(loaded, 200)]);
  expect(imageCandidates(photo.thumb, photo.full)[0]).toBe(loaded);
});
it("Ozon дополняет дубликат оригинала отдельным превью", () => {
  const full = "https://ir.ozone.ru/s3/multimedia-a/wc1000/1.jpg?a=1",
    thumb = full.replace("wc1000", "wc200");
  expect(
    ozonReview({
      ...row,
      content: { photos: [full] },
      media: [{ thumb, full }],
    })?.photos,
  ).toEqual([{ thumb, full }]);
});

const uuid = "dfcb4e64-8dee-4286-adbb-9cf7d418856c";
const geo = "https://mow-feedback-uuid-06-cdn-06.geobasket.ru/" + uuid + "/";
it("распознаёт ссылку WB с UUID, включая отдельный объект photoLinks", () => {
  const full = geo + "fs.webp",
    thumb = geo + "ms.webp";
  for (const input of [
    { photo: [full] },
    { photoLinks: { fullSize: full } },
    {
      photoLinks: [
        { miniSize: "/" + uuid + "/ms.webp", fullSize: full.slice(8) },
      ],
    },
  ]) {
    const parsed = wbReview({ ...row, ...input });
    expect(parsed?.photos).toEqual([{ thumb, full }]);
    expect(wbReview(parsed)?.photos).toEqual([{ thumb, full }]);
  }
  expect(imageCandidates(thumb, full).slice(0, 2)).toEqual([thumb, full]);
  expect(
    rememberPhoto(full.replace("geobasket.ru", "geobasket.ru.example.org")),
  ).toBeUndefined();
});
it("переносит UUID через повторный разбор и подхватывает смену CDN без vol/part", () => {
  const parsed = wbReview({ ...row, photo: [{ uuid }] })!;
  const initial = wbReview(parsed)!.photos[0]!;
  expect(initial.full).toContain(uuid);
  const full =
    geo.replace("mow-feedback-uuid-06-cdn-06", "mow-feedback-uuid-04-cdn-07") +
    "fs.webp?key=one";
  expect(rememberPhoto(full)).toBe(uuid);
  expect(imageCandidates(initial.full, initial.thumb)[0]).toBe(full);
  expect(imageCandidates(initial.thumb, initial.full)).toContain(full);
  expect(wbReview({ ...row, photo: [uuid] })?.photos[0]?.full).toBe(full);
  expect(
    imageCandidates(initial.thumb, initial.full).every((url) =>
      /\.(?:geo|wb)basket\.ru\//.test(url),
    ),
  ).toBe(true);
});

it("восстанавливает скрытый слот UUID после появления адреса в DOM Wildberries", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const id = "a901f1c9-8c60-4e95-a582-35cceb8bcaf7";
  const review = wbReview({ ...row, photo: [id] })!;
  const full =
    "https://mow-feedback-uuid-04-cdn-04.geobasket.ru/" + id + "/fs.webp";
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = async () =>
    act(() =>
      root.render(createElement(PhotoGallery, { photos: review.photos })),
    );
  const img = () => container.querySelector("img")!;
  const fail = async () =>
    act(() => {
      img().dispatchEvent(new Event("error"));
    });
  const card = document.createElement("article");
  card.dataset.feedbackId = review.id;
  const actual = document.createElement("img");
  actual.src = full;
  Object.defineProperties(actual, {
    complete: { value: true },
    naturalWidth: { value: 640 },
  });
  card.append(actual);
  try {
    await render();
    expect(img().getAttribute("referrerpolicy")).toBe("origin");
    for (const url of imageCandidates(
      review.photos[0]!.thumb,
      review.photos[0]!.full,
    )) {
      expect(img().src).toBe(url);
      await fail();
    }
    expect(img()).toBeNull();
    document.body.append(card);
    expect(collectWbImages(new Map([[review.id, review]])).changed).toBe(true);
    expect(review.photos).toHaveLength(1);
    await render();
    expect(img().src).toBe(full.replace("fs.webp", "ms.webp"));
    await fail();
    expect(img().src).toBe(full);
  } finally {
    card.remove();
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
