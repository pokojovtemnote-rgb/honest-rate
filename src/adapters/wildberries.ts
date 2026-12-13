import {
  wbKeyPhoto,
  rememberPhoto,
  wbImageUrl,
  wbPhotoId,
  wbPhotos,
} from "./wbPhotos";
import { domPhotos } from "./photos";
import type { Review } from "../types/review";
import { str, list, obj, record } from "../core/json";
import { iso, rating, stars, productData, read } from "./common";
export const wbMarker = "HONEST_RATE_WB_HOOK";
export function wbSku(url = location.href) {
  return (
    /^\/catalog\/(\d+)\/detail\.aspx(?:[/?#]|$)/i.exec(
      url.replace(/^https?:\/\/[^/]+/i, ""),
    )?.[1] ?? ""
  );
}
const numeric = (s: string) => (/^[1-9]\d{0,14}$/.test(s) ? s : "");
export function wbPage(sku = wbSku()) {
  const page = productData(sku);
  let imtId = numeric(
    str(
      document.querySelector("[data-imt-id]")?.getAttribute("data-imt-id"),
      read('meta[name="imtId"]'),
    ),
  );
  if (!imtId && numeric(sku)) {
    const key = new RegExp('"(?:nmId|nm_id|id)"\\s*:\\s*"?' + sku + "(?!\\d)");
    for (const el of document.querySelectorAll("script:not([src])")) {
      const source = el.textContent || "";
      if (!/imtId|imt_id|"root"/.test(source)) continue;
      const i = source.search(key);
      if (i < 0 && /"(?:nmId|nm_id)"/.test(source)) continue;
      const block =
        i < 0
          ? source
          : source
              .slice(source.lastIndexOf("{", i) + 1, i + 1500)
              .split(/[{}]/)[0]!;
      imtId = numeric(
        block.match(/"(?:imtId|imt_id)"\s*:\s*"?(\d+)/)?.[1] ??
          (i >= 0 ? block.match(/"root"\s*:\s*"?(\d+)/)?.[1] : "") ??
          "",
      );
      if (imtId) break;
    }
  }
  const image = document.querySelector<HTMLImageElement>(
    'img[src*="/' + sku + '/images/"]',
  );
  const basket =
    (image?.src || "").match(/^https:\/\/basket-(\d+)\.wbbasket\.ru\//)?.[1] ??
    "";
  return {
    ...page,
    imtId,
    basket,
    marketplaceRating:
      page.marketplaceRating ??
      rating(
        read(
          ".product-review__rating,.product-page__rating,.productReviewRating",
        ),
      ),
  };
}
export function cardInfo(value: unknown, sku: string, staticCard = false) {
  const root = obj(value),
    inner = obj(root.data);
  const card = [
    ...list(inner.products),
    ...list(root.products),
    inner.product,
    root.product,
    root,
    inner,
  ]
    .filter(record)
    .find(
      (x) =>
        str(x.nm_id, x.nmId, x.id) === sku ||
        (staticCard && !str(x.nm_id, x.nmId, x.id) && !!x.imt_id),
    );
  if (!card) return;
  return {
    skuId: sku,
    imtId: numeric(str(card.root, card.imt_id, card.imtId)),
    title: str(card.name, card.imt_name, card.title),
    marketplaceRating: rating(
      card.reviewRating,
      card.feedbackRating,
      card.rating,
      card.marketplaceRating,
    ),
    variants: list(card.colors).map((x) => ({
      skuId: str(obj(x).id, obj(x).nmId),
      name: str(obj(x).name),
    })),
  };
}
export function feedbackList(value: unknown) {
  const r = obj(value);
  return list(r.feedbacks ?? obj(r.data).feedbacks);
}
export function wbReview(value: unknown): Review | undefined {
  const r = obj(value),
    p = obj(r.productDetails);
  const id = str(r.id, r.feedbackId, r.uuid),
    score = stars(r.productValuation ?? r.rating);
  if (!score || !id) return;
  const readyPhotos = Array.isArray(r.photos)
    ? r.photos
        .filter((p) => obj(p).isReady !== false)
        .map((p) => wbKeyPhoto(obj(p).key) ?? p)
    : r.photos;
  const photos = wbPhotos({ ...r, photos: readyPhotos });
  return {
    id,
    marketplace: "wb",
    skuId: str(r.nmId, p.nmId, r.nm_id, r.skuId),
    variantLabel: str(r.color, p.color, r.matchingSize, r.variantLabel),
    rating: score,
    createdAt: iso(r.createdDate ?? r.createdAt),
    text: str(r.text),
    pros: str(r.pros),
    cons: str(r.cons),
    photos,
    hasPhotos:
      photos.length > 0 ||
      r.hasPhotos === true ||
      r.photo === true ||
      [r.photo, readyPhotos, r.photoLinks, r.photosFullSize].some(
        (x) =>
          list(x).length > 0 ||
          (typeof x === "string" && !!x.trim()) ||
          (record(x) && Object.keys(x).length > 0),
      ),
    authorName: str(obj(r.wbUserDetails).name, r.userName, r.authorName),
  };
}
export function basketURL(sku: string, hint = "") {
  const vol = Math.floor(Number(sku) / 100000),
    part = Math.floor(Number(sku) / 1000);
  const limits = [
    143, 287, 431, 719, 1007, 1061, 1115, 1169, 1313, 1601, 1655, 1919, 2045,
    2189,
  ];
  const index =
    vol <= 2189
      ? limits.findIndex((n) => vol <= n) + 1
      : 14 + Math.ceil((vol - 2189) / 216);
  const host = /^\d{1,3}$/.test(hint) ? hint : String(index).padStart(2, "0");
  return (
    "https://basket-" +
    host +
    ".wbbasket.ru/vol" +
    vol +
    "/part" +
    part +
    "/" +
    sku +
    "/info/ru/card.json"
  );
}
async function cascade<T>(
  urls: string[],
  parse: (data: unknown, url: string) => T | undefined,
) {
  const failures: string[] = [];
  for (const url of urls) {
    const u = new URL(url);
    const source =
      u.hostname + " " + (u.pathname.match(/\/(v\d+)\//)?.[1] ?? "card.json");
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(4200),
        credentials: "omit",
        redirect: "error",
      });
      if (!res.ok) {
        failures.push(source + " · HTTP " + res.status);
        continue;
      }
      const json: unknown = await res.json();
      const value = parse(json, url);
      if (value !== undefined) return { value, source };
      failures.push(source + " · нет данных");
    } catch (e) {
      failures.push(
        source +
          (e instanceof SyntaxError
            ? " · не JSON"
            : e instanceof Error && e.name === "TimeoutError"
              ? " · тайм-аут"
              : " · ошибка сети"),
      );
    }
  }
  throw Error(failures.find((s) => s.includes("HTTP")) ?? failures[0]);
}
export async function fetchWB(
  page: ReturnType<typeof wbPage>,
  interceptedId = "",
) {
  const sku = numeric(page.skuId);
  if (!sku) throw Error("Неверный артикул");
  let imtId = numeric(interceptedId);
  let card: ReturnType<typeof cardInfo>;
  if (!imtId) {
    const query = "/detail?appType=1&curr=rub&dest=-1257786&nm=" + sku;
    try {
      card = (
        await cascade(
          [
            "https://card.wb.ru/cards/v4" + query,
            "https://card.wb.ru/cards/v2" + query,
            "https://u-card.wb.ru/cards/v4" + query,
            basketURL(sku, page.basket),
          ],
          (value, url) => {
            const c = cardInfo(value, sku, url.endsWith("card.json"));
            return c?.imtId ? c : undefined;
          },
        )
      ).value;
      imtId = card.imtId;
    } catch (e) {
      imtId = numeric(page.imtId);
      if (!imtId) throw e;
    }
  }
  const urls = [2, 1].flatMap((v) =>
    [2, 1].map(
      (n) => "https://feedbacks" + n + ".wb.ru/feedbacks/v" + v + "/" + imtId,
    ),
  );
  let empty = "";
  try {
    const result = await cascade(urls, (value, url) => {
      const reviews = feedbackList(value)
        .map(wbReview)
        .filter((r) => r !== undefined);
      if (reviews.length) return reviews;
      const raw = obj(value).feedbacks ?? obj(obj(value).data).feedbacks;
      if (Array.isArray(raw) && raw.length === 0)
        empty = new URL(url).hostname + " · нет отзывов";
    });
    return {
      ...card,
      skuId: sku,
      imtId,
      title: card?.title || page.title,
      marketplaceRating: card?.marketplaceRating ?? page.marketplaceRating,
      reviews: result.value,
      source: result.source,
    };
  } catch (e) {
    if (!empty) throw e;
    return {
      skuId: sku,
      imtId,
      title: card?.title || page.title,
      marketplaceRating: card?.marketplaceRating ?? page.marketplaceRating,
      reviews: [],
      source: empty,
    };
  }
}
export const wbCards =
  '[data-feedback-id],.feedback,li.feedback__item,.product-feedback__item,[itemprop="review"]';
export function captureWbResources(
  entries = performance.getEntriesByType("resource"),
) {
  for (const entry of entries) {
    const status = (entry as PerformanceResourceTiming).responseStatus;
    if (!status || (status >= 200 && status < 300))
      rememberPhoto(entry.name, !!status);
  }
}
export function collectWbImages(rows: Map<string, Review>) {
  let changed = false,
    enriched = false;
  for (const card of document.querySelectorAll(wbCards)) {
    if (card.querySelector("[data-feedback-id]")) continue;
    const links: string[] = [];
    for (const img of card.querySelectorAll("img")) {
      const loaded = img.complete && img.naturalWidth > 0;
      const src = img.currentSrc || img.src;
      const url = wbImageUrl(src) ?? wbImageUrl(img.dataset.src ?? "");
      if (!url) continue;
      if (rememberPhoto(url.href, loaded && url.href === src)) changed = true;
      links.push(url.href);
    }
    const row = rows.get(
      str(
        card.getAttribute("data-feedback-id"),
        card.getAttribute("data-id"),
        card.id,
      ),
    );
    if (row && links.length) {
      const known = new Set(
        row.photos.map((p) => wbPhotoId(p.thumb) ?? wbPhotoId(p.full)),
      );
      const additions = wbPhotos({ photos: links }).filter(
        (p) => !known.has(wbPhotoId(p.thumb)),
      );
      if (!additions.length) continue;
      row.photos = [...row.photos, ...additions];
      row.hasPhotos = true;
      enriched = true;
    }
  }
  return { changed, enriched };
}
export function wbDom(
  sku: string,
  owners: WeakMap<Element, { sku: string; id: string }>,
) {
  const rows: Review[] = [];
  for (const el of document.querySelectorAll(wbCards)) {
    if (el.querySelector(wbCards)) continue;
    const star = el.querySelector(
      '[class*="star"],[class*="Star"],[data-rating]',
    );
    const starClass = Array.from(
      el.querySelectorAll('[class*="star"],[class*="rating"]'),
      (node) => node.getAttribute("class"),
    ).join(" ");
    const score = stars(
      str(
        el.getAttribute("data-rating"),
        star?.getAttribute("data-rating"),
        read('[itemprop="ratingValue"]', el),
        starClass.match(/(?:stars?|rating)[-_]{1,2}([1-5])(?:\s|$)/i)?.[1],
        star?.getAttribute("aria-label")?.match(/[1-5]/)?.[0],
        el.querySelectorAll(".star.active,.star--active").length,
      ),
    );
    if (!score) continue;
    const pros = read(".feedback__pros,[data-pros]", el),
      cons = read(".feedback__cons,[data-cons]", el);
    const text =
      read(
        '.feedback__text,.feedback__comment,[itemprop="reviewBody"],[data-review-text]',
        el,
      ) || (!pros && !cons ? read(".feedback__content", el) : "");
    const time = read('time,[itemprop="datePublished"],.feedback__date', el);
    const id =
      str(
        el.getAttribute("data-feedback-id"),
        el.getAttribute("data-id"),
        el.id,
      ) ||
      "dom:" +
        JSON.stringify([
          score,
          text,
          pros,
          cons,
          time,
          read(".feedback__name", el),
        ]);
    const old = owners.get(el);
    if (old && old.sku !== sku && old.id === id) continue;
    owners.set(el, { sku, id });
    const photos = domPhotos(el).map((photo) =>
      photo.thumb === photo.full && wbImageUrl(photo.full)
        ? (wbPhotos({ photo: photo.full })[0] ?? photo)
        : photo,
    );
    rows.push({
      id,
      marketplace: "wb",
      skuId: str(
        el.getAttribute("data-nm-id"),
        el.getAttribute("data-nmid"),
        wbSku(
          el.querySelector('a[href*="/catalog/"]')?.getAttribute("href") || "",
        ),
      ),
      rating: score,
      createdAt: iso(time.replace(/^(\d\d)\.(\d\d)\.(\d{4}).*/, "$3-$2-$1")),
      text,
      pros,
      cons,
      photos,
      hasPhotos: photos.length > 0,
    });
  }
  return rows;
}
