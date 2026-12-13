import { obj, str, list, record } from "../core/json";
export interface ProductStats {
  total?: number;
  variant?: number;
  stars?: Record<string, number>;
}
export interface OzonMeta extends ProductStats {
  nextPage?: string;
  average?: number;
}
function count(...args: unknown[]) {
  for (const v of args) {
    const s = str(v).replace(/[\s\u2009\u202f]/g, "");
    if (/^\d{1,10}$/.test(s)) return Number(s);
  }
}
export function readCounts(text: string, stats: ProductStats) {
  for (const [name, key] of [
    ["все отзывы", "total"],
    ["этот вариант товара", "variant"],
  ] as const) {
    const match = new RegExp(
      name + "[\\s:·(]*(\\d{1,3}(?:[\\s\\u202f]+\\d{3})+(?!\\d)|\\d+)",
      "i",
    ).exec(text);
    const n = count(match?.[1]);
    if (n !== undefined) stats[key] = n;
  }
}
export function ozonMeta(root: unknown): OzonMeta {
  const meta: OzonMeta = {};
  const data = obj(root);
  const states = obj(data.widgetStates ?? obj(data.data).widgetStates ?? root);
  function cursor(x: Record<string, unknown>) {
    const p = obj(x.paging ?? x.pagination);
    const next = str(
      p.nextPage,
      obj(p.nextButton).link,
      x.nextPage,
      obj(x.nextButton).link,
      obj(x.nextPage).url,
      obj(p.nextPage).url,
      obj(p.nextPage).link,
    );
    const url = str(x.pageUrl, p.pageUrl);
    if (/^\d+$/.test(next) && url && !url.includes("url=")) {
      const [path, query] = url.split("#")[0]!.split("?");
      const params = new URLSearchParams(query);
      params.set("page", next);
      params.delete("cursor");
      meta.nextPage = path + "?" + params.toString();
    } else if (next) meta.nextPage = next;
    else if (!meta.nextPage && url) meta.nextPage = url;
  }
  cursor(data);
  cursor(obj(data.data));
  for (const [key, value] of Object.entries(states)) {
    if (
      !/listreviews|reviewproductscore|reviewshelfpaginator|reviewfilters|productreviews|reviewsort/i.test(
        key,
      )
    )
      continue;
    let raw: unknown = value;
    if (typeof raw === "string")
      try {
        raw = JSON.parse(raw);
      } catch {
        continue;
      }
    const s = obj(raw);
    cursor(s);
    const total = count(
      s.allReviewsCount,
      s.reviewsCount,
      s.totalCount,
      s.total,
      /productscore/i.test(key) ? s.count : undefined,
    );
    const variant = count(
      s.variant,
      s.variantReviewsCount,
      s.currentSkuReviewsCount,
      s.currentVariantCount,
      s.skuReviewsCount,
    );
    if (
      total !== undefined &&
      (meta.total === undefined || /productscore/i.test(key))
    )
      meta.total = total;
    if (variant !== undefined) meta.variant = variant;
    const avg = Number(
      str(s.totalScore, s.averageRating, s.score).replace(",", "."),
    );
    if (avg > 0 && avg <= 5) meta.average = avg;
    const dist =
      s.ratingDistribution ??
      s.scoreDistribution ??
      s.scores ??
      s.stars ??
      s.ratings ??
      s.distribution;
    const stars: Record<string, number> = {};
    for (const [k, v] of Object.entries(
      Array.isArray(dist)
        ? Object.fromEntries(
            list(dist).map((x) => [
              str(
                obj(x).score,
                obj(x).star,
                obj(x).rating,
                obj(x).stars,
                obj(x).value,
              ),
              x,
            ]),
          )
        : obj(dist),
    )) {
      const n = count(obj(v).count, obj(v).reviewsCount, v);
      if (/^[1-5]$/.test(k) && n !== undefined) stars[k] = n;
    }
    if (Object.keys(stars).length) meta.stars = stars;
    function labels(x: unknown, depth: number) {
      if (depth > 6) return;
      if (Array.isArray(x)) {
        for (const item of list(x).slice(0, 60)) labels(item, depth + 1);
      } else if (record(x)) {
        readCounts(
          str(x.title, x.label, x.text, x.name) +
            " " +
            str(x.count, x.counter, x.subtitle, x.value),
          meta,
        );
        for (const [k, v] of Object.entries(x))
          if (k !== "reviews" && k !== "comments" && typeof v === "object")
            labels(v, depth + 1);
      }
    }
    labels(s, 0);
  }
  return meta;
}
export function selectedVariant(title: string) {
  const attributes = Array.from(
    document.querySelectorAll(
      '[data-widget*="Characteristics"] dl,[data-widget*="Characteristics"] tr,[data-widget*="Aspects"] [aria-checked="true"]',
    ),
  )
    .map(
      (el) =>
        Array.from(el.children)
          .map((c) => c.textContent)
          .join(": ") ||
        el.textContent ||
        "",
    )
    .filter((text) =>
      /форм.фактор|количество в упаковке|[аa]{2,4}|\d+\s*шт/i.test(text),
    );
  return [title, ...attributes].join("; ");
}
export function pageStats() {
  const stats: OzonMeta = {};
  for (const el of document.querySelectorAll(
    '[data-widget*="Review"],#section-opinions,[id*="webListReviews"][data-state],[id*="webReviewProductScore"][data-state]',
  )) {
    const state = el.getAttribute("data-state");
    if (state)
      Object.assign(
        stats,
        ozonMeta({
          [el.id || el.getAttribute("data-widget") || "webListReviews"]: state,
        }),
      );
    const labels = el.querySelectorAll(
      'button,[role="tab"],label,[role="radio"]',
    );
    for (const node of labels) readCounts(node.textContent || "", stats);
    if (
      el.matches(
        '[data-widget*="ReviewProductScore"],[id*="ReviewProductScore"]',
      )
    ) {
      for (const row of el.querySelectorAll(
        "[data-stars],[aria-label],li,button",
      )) {
        const label = str(row.getAttribute("aria-label"), row.textContent);
        const star = str(
          row.getAttribute("data-stars"),
          label.match(/^([1-5])\s*(?:★|зв[её]зд)/i)?.[1],
        );
        const n = count(
          row.getAttribute("data-count"),
          label.match(/(?:★|зв[её]зд[аы]?)[\s:(·—-]*([\d\s]+)\)?$/i)?.[1],
        );
        if (/^[1-5]$/.test(star) && n !== undefined)
          (stats.stars ??= {})[star] = n;
      }
    }
    if (stats.variant === undefined || stats.total === undefined)
      readCounts((el.textContent || "").slice(0, 600), stats);
  }
  const next = Array.from(
    document.querySelectorAll<HTMLAnchorElement>(
      '[data-widget*="Reviews"] a[href],#section-opinions a[href],#section-reviews a[href]',
    ),
  ).find((el) => {
    if (el.origin !== location.origin) return false;
    if (el.rel === "next" || /^дальше$/i.test(el.textContent?.trim() || ""))
      return true;
    const current = Number(
      el.closest("nav")?.querySelector('[aria-current="page"]')?.textContent ||
        new URL(location.href).searchParams.get("page") ||
        1,
    );
    return (
      el.pathname.includes("/reviews/") &&
      Number(new URL(el.href).searchParams.get("page")) === current + 1
    );
  });
  if (next) stats.nextPage = next.href;
  return stats;
}
export function variantText(...values: unknown[]) {
  return values
    .map((v) =>
      Array.isArray(v)
        ? list(v)
            .map(
              (x) =>
                str(obj(x).name, obj(x).title) +
                ": " +
                str(obj(x).value, obj(x).text),
            )
            .join("; ")
        : record(v)
          ? Object.entries(v)
              .map(([k, val]) => k + ": " + str(val))
              .join("; ")
          : str(v),
    )
    .filter(Boolean)
    .join("; ");
}
export function differentVariant(current: string, review: string) {
  const patterns = [
    /(?:^|[^a-zа-я])([aа]{2,4})(?![a-zа-я])/gi,
    /(?:количество (?:в упаковке|предметов)|в упаковке|комплект)\s*:?\s*(\d+)|(\d+)\s*шт/gi,
  ];
  for (const re of patterns) {
    const values = (s: string) =>
      new Set(
        Array.from(s.toLowerCase().matchAll(re), (m) =>
          (m[1] || m[2] || "").replace(/а/g, "a"),
        ),
      );
    const selected = values(current),
      other = values(review);
    if (
      selected.size === 1 &&
      other.size === 1 &&
      ![...selected].some((v) => other.has(v))
    )
      return true;
  }
  return false;
}
