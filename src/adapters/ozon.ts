import { variantText } from "./ozonMeta";
import { photoLinks, domPhotos } from "./photos";
import type { Review } from "../types/review";
import { str, list, obj, record } from "../core/json";
import { read, productData, rating, stars, iso } from "./common";
export const marker = "HONEST_RATE_OZON_HOOK";
export function ozonSku(url = location.href) {
  return /\/product\/(?:[^/?#]*-)?(\d+)(?:[/?#]|$)/.exec(url)?.[1] ?? "";
}
export function lowScorePage(url: URL) {
  const params = url.searchParams;
  const ratings = params.getAll("rating").flatMap((value) => value.split(","));
  return (
    params.get("sort") === "score_asc" ||
    (ratings.length > 0 && ratings.every((r) => /^[123]$/.test(r.trim())))
  );
}
export function ozonPage() {
  const page = productData(ozonSku());
  return {
    ...page,
    marketplaceRating:
      page.marketplaceRating ??
      rating(
        read(
          '[data-widget="webSingleProductScore"] span,[data-widget="webReviewProductScore"]',
        ),
      ),
  };
}
export function ozonReview(value: unknown): Review | undefined {
  const r = obj(value),
    c = obj(r.content),
    p = obj(r.product ?? r.item ?? c.product ?? r.productInfo),
    v = obj(r.variant),
    published = obj(r.publishedProduct),
    author = obj(r.author);
  const id = str(r.uuid, r.reviewId, r.id),
    score = stars(
      obj(r.rating).value ??
        r.rating ??
        r.score ??
        c.score ??
        c.rating ??
        r.stars,
    );
  if (!score || !id) return;
  const photos = photoLinks(
    c.photos,
    r.photos,
    c.images,
    r.images,
    r.media,
    c.media,
    obj(r.media).photos,
    obj(c.media).photos,
  );
  return {
    id,
    marketplace: "ozon",
    skuId: str(
      r.skuId,
      r.sku,
      obj(r.context).sku,
      published.sku,
      published.skuId,
      published.itemId,
      published.productId,
      published.id,
      r.itemId,
      r.productId,
      /^\d+$/.test(str(r.publishedProduct)) ? r.publishedProduct : undefined,
      v.sku,
      v.productId,
      r.variantSku,
      p.sku,
      p.skuId,
      p.id,
      /^\d+$/.test(str(r.product)) ? r.product : undefined,
      obj(r.itemReviewed).sku,
      ozonSku(str(p.link, p.url)),
    ),
    variantLabel:
      str(r.variantLabel) ||
      variantText(
        r.itemName,
        r.variantText,
        c.variant,
        v.name,
        r.variant,
        p.name,
        p.title,
        r.productName,
        r.characteristics,
        r.attributes,
        r.variantAttributes,
        published.itemName,
        published.name,
        published.attributes,
        published.characteristics,
      ),
    sampleType:
      r.sampleType === "negative_probe" ? "negative_probe" : "natural",
    rating: score,
    createdAt: iso(
      r.createdAt ?? r.publishedAt ?? r.date ?? r.created ?? r.createdDate,
    ),
    text: str(r.text, c.text, r.comment, c.comment, r.content),
    pros: str(
      r.pros,
      c.pros,
      c.positive,
      r.positive,
      r.advantages,
      c.advantages,
    ),
    cons: str(
      r.cons,
      c.cons,
      c.negative,
      r.negative,
      r.disadvantages,
      c.disadvantages,
    ),
    photos,
    hasPhotos:
      photos.length > 0 ||
      r.hasPhotos === true ||
      [
        r.photos,
        r.images,
        c.photos,
        c.images,
        r.media,
        c.media,
        obj(r.media).photos,
      ].some((x) => list(x).length > 0),
    authorName: str(r.authorName, author.name, r.author),
    verifiedPurchase:
      typeof r.verifiedPurchase === "boolean" ? r.verifiedPurchase : undefined,
  };
}
export function extractOzon(root: unknown, onRating?: (value: number) => void) {
  const found = new Map<string, Review>();
  let budget = 60000,
    bytes = 8000000;
  function visit(x: unknown, depth: number, context: boolean, summary = false) {
    if (--budget < 0 || depth > 24) return;
    if (typeof x === "string") {
      if (!/^\s*[\[{]/.test(x) || x.length > bytes) return;
      bytes -= x.length;
      try {
        const parsed: unknown = JSON.parse(x);
        visit(parsed, depth + 1, context, summary);
      } catch {
        return;
      }
    } else if (Array.isArray(x)) {
      for (const child of list(x)) {
        if (budget <= 0) break;
        visit(child, depth + 1, context);
      }
    } else if (record(x)) {
      if (summary || (context && Array.isArray(x.reviews))) {
        const score = rating(
          x.totalScore,
          x.averageRating,
          x.ratingValue,
          x.score,
          x.rating,
          obj(x.rating).value,
        );
        if (score) onRating?.(score);
      }
      if (context && !summary && !Array.isArray(x.reviews)) {
        const review = ozonReview(x);
        if (review) {
          if (
            (found.get(review.id)?.photos.length ?? -1) <= review.photos.length
          )
            found.set(review.id, review);
          return;
        }
      }
      for (const [k, v] of Object.entries(x)) {
        if (budget <= 0) break;
        if (typeof v === "object" || typeof v === "string")
          visit(
            v,
            depth + 1,
            /reviews|comments/i.test(k) ||
              (context &&
                !/product$|author|summary|rating|analytics|recommend/i.test(k)),
            /webSingleProductScore|webReviewProductScore|aggregateRating|reviewSummary/i.test(
              k,
            ),
          );
      }
    }
  }
  visit(root, 0, false);
  return [...found.values()];
}
export function receiveOzon(
  event: MessageEvent<unknown>,
  rows: Map<string, Review>,
) {
  const data = obj(event.data);
  if (
    event.source !== window ||
    event.origin !== location.origin ||
    data.source !== marker ||
    !location.pathname.startsWith("/product/") ||
    (data.url !== undefined && ozonSku(str(data.url)) !== ozonSku())
  )
    return false;
  let changed = false;
  for (const x of list(data.payload).slice(0, 5000)) {
    const row = ozonReview(x);
    if (row) {
      const prev = rows.get(row.id);
      if (prev && prev.photos.length > row.photos.length) {
        row.photos = prev.photos;
        row.hasPhotos = true;
      }
      rows.set(row.id, row);
      changed = true;
    }
  }
  return changed;
}
const cards =
  '[data-review-uuid],[data-review-id],[itemprop="review"],[data-widget="webListReviews"] [data-review]';
const states = new WeakMap<Element, { raw: string; rows: Review[] }>();
export function domReviews(
  sku?: string,
  owners?: WeakMap<Element, { sku: string; id: string }>,
) {
  const rows: Review[] = [];
  for (const node of document.querySelectorAll(
    '[data-state][id*="ListReviews"],[data-state][data-widget*="ListReviews"]',
  )) {
    const raw = node.getAttribute("data-state") || "";
    if (!raw) continue;
    let cached = states.get(node);
    if (!cached || cached.raw !== raw) {
      cached = { raw, rows: extractOzon({ webListReviews: raw }) };
      states.set(node, cached);
    }
    if (sku && owners) {
      const owner = owners.get(node);
      if (owner && owner.sku !== sku && owner.id === raw) continue;
      owners.set(node, { sku, id: raw });
    }
    for (const row of cached.rows) rows.push(row);
  }
  for (const el of document.querySelectorAll(cards)) {
    const id = str(
      el.getAttribute("data-review-uuid"),
      el.getAttribute("data-review-id"),
      el.getAttribute("data-review"),
      el.id,
    );
    // SPA navigation can change the URL before the old review nodes disappear.
    if (sku && owners) {
      const owner = owners.get(el);
      if (owner && owner.sku !== sku && owner.id === id) continue;
      owners.set(el, { sku, id });
    }
    const label = el
      .querySelector('[aria-label*="из 5"],[aria-label*="звезд"]')
      ?.getAttribute("aria-label");
    const link = el.querySelector('a[href*="/product/"]');
    const score = str(
      el.getAttribute("data-rating"),
      el
        .querySelector("[data-rating-value]")
        ?.getAttribute("data-rating-value"),
      read('[itemprop="ratingValue"],[data-rating-value]', el),
      label?.match(/[1-5]/)?.[0],
      el.querySelectorAll(
        'svg[data-filled="true"],svg[style*="--graphicRating"]',
      ).length,
    );
    const row = ozonReview({
      id,
      rating: score,
      skuId: str(
        el.getAttribute("data-sku"),
        el.getAttribute("data-product-id"),
        ozonSku(link?.getAttribute("href") ?? ""),
      ),
      variantLabel: link?.textContent,
      createdAt: read('time,[itemprop="datePublished"]', el),
      text: read(
        '[itemprop="reviewBody"],[data-review-text],span[style*="white-space"]',
        el,
      ),
      pros: read("[data-pros]", el),
      cons: read("[data-cons]", el),
      photos: domPhotos(el),
    });
    if (row) rows.push(row);
  }
  return rows;
}
function pause(signal: AbortSignal, min: number, max: number) {
  return new Promise<void>((resolve) => {
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    const timer = setTimeout(
      done,
      min + Math.floor(Math.random() * (max - min + 1)),
    );
    if (signal.aborted) done();
    else signal.addEventListener("abort", done, { once: true });
  });
}
const sections =
  '#section-opinions,[data-widget="webListReviews"],[id*="ListReviews"],#section-reviews';
export async function loadMoreOzonReviews(
  signal: AbortSignal,
  steps = 6,
  progress?: (step: number) => void,
) {
  const sku = ozonSku();
  const stopped = () => signal.aborted || sku !== ozonSku();
  const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    .matches
    ? "instant"
    : "smooth";
  const findList = () =>
    document.querySelector(sections) ?? document.querySelector(cards);
  if (stopped()) return false;
  if (!findList()) {
    progress?.(0);
    const anchor = document.querySelector(
      '[data-widget="webReviewProductScore"],a[href$="#section-opinions"],a[href$="#section-reviews"],a[href*="/reviews/"]',
    );
    if (anchor) {
      anchor.scrollIntoView({ behavior, block: "start" });
      await pause(signal, 450, 650);
    }
    for (let i = 0; i < 30 && !stopped() && !findList(); i++) {
      window.scrollBy({ top: window.innerHeight * 0.8, behavior });
      await pause(signal, 450, 650);
    }
  }
  let found = false;
  for (let i = 0; i < Math.min(steps, 6) && !stopped(); i++) {
    const section =
      document.querySelector(sections) ??
      document.querySelector('[data-widget="webReviewProductScore"]');
    const list =
      document.querySelector('[data-widget="webListReviews"]') ?? section;
    const reviews = (list ?? document).querySelectorAll(cards);
    const end =
      reviews[reviews.length - 1] ??
      Array.from(document.querySelectorAll(cards)).at(-1) ??
      list;
    if (!end) break;
    found = true;
    progress?.(i + 1);
    end.scrollIntoView({ behavior, block: "end" });
    await pause(signal, 400, 600);
    if (stopped()) break;
    const scope =
      list?.closest("#section-opinions,#section-reviews") ??
      list ??
      end.closest('[data-widget*="Reviews"]');
    const next = Array.from(
      scope?.querySelectorAll<HTMLElement>('button,[role="button"],a[href]') ??
        [],
    ).find((el) => {
      if (
        el.closest(cards) ||
        el.closest("[hidden],[inert]") ||
        el.matches(':disabled,[aria-disabled="true"]')
      )
        return false;
      if (
        el instanceof HTMLAnchorElement &&
        el.getAttribute("href") !== "#" &&
        (el.origin !== location.origin || ozonSku(el.href) !== sku)
      )
        return false;
      const label = str(el.textContent, el.getAttribute("aria-label"));
      const current = Number(
        scope?.querySelector('[aria-current="page"]')?.textContent ||
          new URL(location.href).searchParams.get("page") ||
          1,
      );
      if (
        el.matches("[rel=next]") ||
        (el.closest('nav,[class*="pagin" i]') && Number(label) === current + 1)
      )
        return true;
      return /^(показать ещ[её](?: \d+)?(?: отзыв(?:а|ов)?)?|дальше)$/i.test(
        str(el.textContent, el.getAttribute("aria-label")).replace(/\s+/g, " "),
      );
    });
    next?.click();
    await pause(signal, 500, 800);
  }
  return found;
}
export function startLoading(progress?: (step: number) => void) {
  const controller = new AbortController();
  return {
    cancel: () => controller.abort(),
    finished: loadMoreOzonReviews(controller.signal, 6, progress),
  };
}
