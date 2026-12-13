import { obj, str } from "../core/json";
import { lowScorePage, ozonSku, loadMoreOzonReviews } from "./ozon";
export const channel = "HONEST_RATE_OZON_PAGES";
export function reviewPath(
  page: string,
  cursor: string,
  pageNumber: number,
  probe = false,
) {
  const current = new URL(page);
  const sku = ozonSku(current.pathname);
  if (!sku) return "";
  const base = current.pathname.match(/^\/product\/[^/]+/)?.[0] + "/reviews/";
  let target = new URL(base, current);
  if (cursor && !/^\d+$/.test(cursor)) {
    try {
      let next = new URL(cursor, target);
      if (next.origin !== current.origin) return "";
      if (next.searchParams.has("url"))
        next = new URL(next.searchParams.get("url")!, target);
      if (
        next.origin !== current.origin ||
        ozonSku(next.pathname) !== sku ||
        !/^\/product\/[^/]+\/(?:reviews\/?)?$/.test(next.pathname)
      )
        return "";
      if (!next.search) return "";
      target = next;
    } catch {
      return "";
    }
  }
  if (probe) {
    target.searchParams.delete("rating");
    if (pageNumber === 1) {
      for (const field of [
        "cursor",
        "page_key",
        "pageKey",
        "offset",
        "last_id",
        "search_page_state",
      ])
        target.searchParams.delete(field);
    }
  }
  if (probe || !cursor || /^\d+$/.test(cursor)) {
    target.searchParams.set(
      "page",
      probe
        ? String(pageNumber)
        : /^\d+$/.test(cursor)
          ? cursor
          : String(pageNumber),
    );
    target.searchParams.set("sort", probe ? "score_asc" : "published_at_desc");
    target.searchParams.set("page_changed", "true");
    if (!probe && Number(target.searchParams.get("page")) > 1)
      target.searchParams.set("layout_container", "reviewshelfpaginator");
  }
  if (!probe && lowScorePage(target)) return "";
  return target.pathname + target.search;
}
export function pagingClient(
  sku: string,
  receive: (packet: unknown, probe: boolean) => void,
) {
  let cursor = "",
    page = 1,
    blocked = false,
    probed = false,
    template = "",
    probeCursor = "";
  const seen = new Set<string>(),
    ids = new Set<string>();
  function setCursor(next: string) {
    if (!next || seen.has(next)) return;
    const path = reviewPath(location.href, next, page);
    if (path && !seen.has(path)) {
      cursor = next;
      if (!/^\d+$/.test(next)) template = path;
    }
  }
  function start(auto: boolean, progress: (n: number) => void) {
    const controller = new AbortController(),
      signal = controller.signal;
    const alive = () => !signal.aborted && ozonSku() === sku;
    async function one(probePage = 0) {
      const probe = probePage > 0;
      const path = reviewPath(
        location.href,
        probe ? (probePage === 1 ? template : probeCursor) : cursor,
        probePage || page,
        probe,
      );
      if (!path || (!probe && seen.has(path))) return false;
      const id = crypto.randomUUID();
      const response = await new Promise<Record<string, unknown>>((resolve) => {
        function finish(packet: Record<string, unknown>) {
          clearTimeout(timeout);
          window.removeEventListener("message", onMessage);
          signal.removeEventListener("abort", cancel);
          resolve(packet);
        }
        function cancel() {
          window.postMessage(
            { source: channel, id, cancel: true },
            location.origin,
          );
          finish({});
        }
        function onMessage(e: MessageEvent<unknown>) {
          const data = obj(e.data);
          if (
            e.source === window &&
            e.origin === location.origin &&
            data.source === channel + "_RESULT" &&
            data.id === id
          )
            finish(data);
        }
        const timeout = setTimeout(cancel, 11500);
        signal.addEventListener("abort", cancel, { once: true });
        window.addEventListener("message", onMessage);
        window.postMessage({ source: channel, id, sku, path }, location.origin);
      });
      if (!alive()) return false;
      if (response.blocked) {
        blocked = true;
        return false;
      }
      if (!Array.isArray(response.payload)) return false;
      if (probe) {
        probeCursor = str(
          obj(response.meta).nextPage,
          obj(response.meta).pageUrl,
        );
        if (!response.payload.length) return probePage === 1 && !!probeCursor;
      } else {
        if (!response.payload.length) return false;
        const batch = response.payload
          .map((r) => str(obj(r).id))
          .filter(Boolean);
        const duplicate = batch.length > 0 && batch.every((id) => ids.has(id));
        for (const id of batch) ids.add(id);
        seen.add(path);
        if (cursor) seen.add(cursor);
        page =
          1 +
          Number(new URL(path, location.href).searchParams.get("page") || page);
        cursor = "";
        setCursor(str(obj(response.meta).nextPage));
        if (duplicate) {
          receive(response, false);
          return false;
        }
      }
      receive(response, probe);
      return true;
    }
    async function run() {
      const limit = auto ? 4 : 6;
      let ok = false,
        attempts = 0;
      if (!blocked)
        for (let i = 0; i < limit && alive(); i++) {
          attempts = i + 1;
          progress(attempts);
          ok = await one();
          if (!ok) break;
        }
      if (!alive()) return false;
      if (!blocked && !probed) {
        probed = await one(1);
        if (probed && alive() && probeCursor) await one(2);
      }
      if (!alive()) return false;
      if (!ok) {
        if (auto && blocked) return false;
        if (!auto) {
          const completed = Math.max(0, attempts - 1);
          return loadMoreOzonReviews(signal, 6 - completed, (step) =>
            progress(step ? step + completed : 0),
          );
        }
        const section = document.querySelector(
          '[data-widget="webListReviews"],#section-opinions,#section-reviews',
        );
        if (
          section &&
          section.getBoundingClientRect().top < innerHeight &&
          section.getBoundingClientRect().bottom >= 0
        )
          return loadMoreOzonReviews(signal, 1);
        return false;
      }
      return ok;
    }
    return { cancel: () => controller.abort(), finished: run() };
  }
  return { setCursor, start };
}
