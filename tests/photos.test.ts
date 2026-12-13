// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { wbReview, wbDom } from "../src/adapters/wildberries";
import {
  ozonReview,
  domReviews,
  loadMoreOzonReviews,
} from "../src/adapters/ozon";
const thumb = "https://cdn.test/s.jpg",
  full = "https://cdn.test/f.jpg";
const raw = { id: "a", rating: 5 };
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
it("prioritizes WB photoLinks and keeps normalized links on the second pass", () => {
  const row = wbReview({
    ...raw,
    photoLinks: [{ miniSize: thumb, fullSize: full }],
    photo: "https://cdn.test/other.jpg",
  });
  expect(wbReview(row)?.photos).toEqual([{ thumb, full }]);
  expect(
    wbReview({
      ...raw,
      photo: [{ preview: thumb, url: full }, "javascript:abc"],
    })?.photos,
  ).toEqual([{ thumb, full }]);
});
it("Ozon comments and media", () => {
  const row = ozonReview({
    ...raw,
    content: { photos: [{ previewUrl: thumb, originalUrl: full }] },
    media: [{ src: full }, { type: "video", src: thumb }],
  });
  expect(ozonReview(row)?.photos).toEqual([{ thumb, full }]);
});
it("ignores avatars and small icons for both sites", () => {
  document.body.innerHTML =
    '<div data-review-id="a" data-feedback-id="a" data-rating="4"><div class="feedback__photos"><img src="https://cdn.test/avatar.jpg"><img width="16" src="https://cdn.test/star.png"><img src="' +
    thumb +
    '"></div></div>';
  for (const row of [wbDom("123", new WeakMap())[0], domReviews()[0]])
    expect(row?.photos).toEqual([{ thumb, full: thumb }]);
});
it("finds lazy list and clicks only list pagination", async () => {
  vi.useFakeTimers();
  const click = vi.fn(),
    scroll = vi.fn();
  const search = vi.fn(() => {
    document.body.innerHTML =
      '<div id="section-opinions"><div data-review-id="12"><button>Показать ещё</button></div><button>Показать ещё</button></div>';
    document.querySelector<HTMLElement>("[data-review-id]")!.scrollIntoView =
      scroll;
    document.querySelectorAll("button")[1]!.onclick = click;
  });
  vi.stubGlobal("scrollBy", search);
  const run = loadMoreOzonReviews(new AbortController().signal);
  await vi.runAllTimersAsync();
  expect(await run).toBe(true);
  expect(search).toHaveBeenCalledOnce();
  expect(scroll).toHaveBeenCalledTimes(6);
  expect(click).toHaveBeenCalledTimes(6);
});
