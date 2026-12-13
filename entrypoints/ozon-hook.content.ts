import {
  lowScorePage,
  extractOzon,
  marker,
  ozonSku,
} from "../src/adapters/ozon";
import { ozonMeta } from "../src/adapters/ozonMeta";
import { observePage } from "../src/adapters/hook";
import { channel } from "../src/adapters/pagination";
import { obj, str } from "../src/core/json";
export default defineContentScript({
  matches: ["*://*.ozon.ru/*"],
  world: "MAIN",
  runAt: "document_start",
  main() {
    const nativeFetch = window.fetch;
    let endpoint = "/api/entrypoint-api.bx/page/json/v2",
      appName = "",
      blocked = false;
    let pending: { id: string; controller: AbortController } | undefined;
    function parse(data: unknown, probe: boolean) {
      const meta = ozonMeta(data);
      const payload = extractOzon(data, (v) => (meta.average ??= v));
      return {
        payload: probe
          ? payload
              .filter((r) => r.rating <= 3)
              .map((r) => ({ ...r, sampleType: "negative_probe" as const }))
          : payload,
        meta,
        marketplaceRating: meta.average,
        probe,
      };
    }
    observePage(
      (url) =>
        Boolean(ozonSku()) ||
        /composer-api|entrypoint-api|page\/json\/v2/.test(url),
      (page, url, data) => {
        const api = new URL(url, location.href);
        if (
          api.origin !== location.origin &&
          !/(^|\.)ozon\.ru$/.test(api.hostname)
        )
          return;
        const path = api.searchParams.get("url") || "";
        const target = ozonSku(path) || ozonSku(page);
        if (!target || target !== ozonSku()) return;
        if (
          api.origin === location.origin &&
          /^\/api\/(?:composer|entrypoint)-api\.bx\/page\/json\/v2\/?$/.test(
            api.pathname,
          )
        )
          endpoint = api.pathname;
        const packet = parse(
          data,
          lowScorePage(new URL(path || page, location.href)) ||
            lowScorePage(api),
        );
        if (packet.payload.length || Object.keys(packet.meta).length)
          window.postMessage(
            {
              source: marker,
              url: location.href,
              ...packet,
            },
            location.origin,
          );
      },
      (url, headers, status) => {
        if (
          !/\/page\/json\/v2/.test(url) ||
          new URL(url, location.href).origin !== location.origin
        )
          return;
        if (headers?.get("x-o3-app-name"))
          appName = headers.get("x-o3-app-name")!;
        if (status === 403 || status === 429) blocked = true;
      },
    );
    window.addEventListener("message", async (e: MessageEvent<unknown>) => {
      const m = obj(e.data);
      if (
        e.source !== window ||
        e.origin !== location.origin ||
        m.source !== channel
      )
        return;
      const id = str(m.id);
      if (!id) return;
      if (m.cancel) {
        if (pending?.id === id) pending.controller.abort();
        return;
      }
      const sku = ozonSku(),
        path = str(m.path);
      if (
        !sku ||
        sku !== m.sku ||
        ozonSku(path) !== sku ||
        !/^\/product\/[^/?#]+\/(?:reviews\/?)?\?/.test(path) ||
        path.length > 6000
      )
        return;
      const reply = (value: object) =>
        window.postMessage(
          { source: channel + "_RESULT", id, blocked, ...value },
          location.origin,
        );
      const navigation = performance.getEntriesByType("navigation")[0];
      if (
        navigation instanceof PerformanceNavigationTiming &&
        [403, 429].includes(navigation.responseStatus)
      )
        blocked = true;
      if (blocked || pending) {
        reply({});
        return;
      }
      const controller = new AbortController();
      pending = { id, controller };
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(
            resolve,
            800 + Math.floor(Math.random() * 501),
          );
          controller.signal.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        if (ozonSku() !== sku || blocked || controller.signal.aborted) {
          reply({});
          return;
        }
        const url = new URL(endpoint, location.origin);
        url.searchParams.set("url", path);
        const res = await nativeFetch.call(window, url.href, {
          credentials: "include",
          redirect: "manual",
          headers: appName ? { "x-o3-app-name": appName } : {},
          signal: controller.signal,
        });
        if (
          res.type === "opaqueredirect" ||
          res.status === 403 ||
          res.status === 429 ||
          res.headers.get("content-type")?.includes("html")
        )
          blocked = true;
        if (blocked || !res.ok) {
          reply({});
          return;
        }
        const body = await res.text();
        if (/^\s*</.test(body)) {
          blocked = true;
          reply({});
          return;
        }
        const data: unknown = JSON.parse(body);
        if (
          /captcha|challenge/i.test(str(obj(data).error, obj(data).type)) ||
          obj(data).captcha
        )
          blocked = true;
        reply(
          blocked
            ? {}
            : parse(data, lowScorePage(new URL(path, location.href))),
        );
      } catch {
        reply({});
      } finally {
        clearTimeout(timeout);
        pending = undefined;
      }
    });
  },
});
