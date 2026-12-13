import { obj, str, list } from "../core/json";
import type { Review } from "../types/review";
export function stars(x: unknown): Review["rating"] | undefined {
  const n = Number(str(x));
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
}
export function rating(...values: unknown[]) {
  for (const v of values) {
    const n = parseFloat(str(v).replace(",", "."));
    if (n > 0 && n <= 5) return n;
  }
  return null;
}
export function iso(value: unknown) {
  const s = str(value);
  const n = /^\d{10,13}$/.test(s)
    ? Number(s) * (s.length === 10 ? 1000 : 1)
    : Date.parse(s);
  return Number.isFinite(n) ? new Date(n).toISOString() : "";
}
export function read(selector: string, root: ParentNode = document) {
  const el = root.querySelector(selector);
  return str(
    el?.getAttribute("content"),
    el?.getAttribute("datetime"),
    el?.textContent,
  );
}
export function productData(sku: string) {
  const items: Record<string, unknown>[] = [];
  for (const script of document.querySelectorAll(
    'script[type="application/ld+json"]',
  )) {
    try {
      const data: unknown = JSON.parse(script.textContent || "");
      for (const x of Array.isArray(data)
        ? list(data)
        : [data, ...list(obj(data)["@graph"])]) {
        const p = obj(x);
        if (p["@type"] === "Product") items.push(p);
      }
    } catch {
      continue;
    }
  }
  const product =
    items.find((p) => sku && str(p.sku, p.productID) === sku) ?? items[0] ?? {};
  return {
    skuId:
      sku ||
      str(
        product.sku,
        product.productID,
        read('[itemprop="sku"],meta[property="product:retailer_item_id"]'),
      ),
    title: str(product.name, read("h1")),
    marketplaceRating: rating(
      obj(product.aggregateRating).ratingValue,
      read('[itemprop="ratingValue"]'),
    ),
  };
}
export function observeUrl(change: () => void) {
  let url = location.href;
  const check = () => {
    if (url !== location.href) {
      url = location.href;
      change();
    }
  };
  const observer = new MutationObserver(check);
  observer.observe(document, { subtree: true, childList: true });
  window.addEventListener("popstate", check);
  window.addEventListener("honest-rate-navigation", check);
  const timer = setInterval(check, 400);
  return () => {
    observer.disconnect();
    clearInterval(timer);
    window.removeEventListener("popstate", check);
    window.removeEventListener("honest-rate-navigation", check);
  };
}
