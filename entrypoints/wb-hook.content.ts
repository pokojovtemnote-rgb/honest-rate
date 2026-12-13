import { wbImageUrl } from "../src/adapters/wbPhotos";
import { observePage } from "../src/adapters/hook";
import {
  wbMarker,
  wbSku,
  cardInfo,
  feedbackList,
} from "../src/adapters/wildberries";
export default defineContentScript({
  matches: ["*://*.wildberries.ru/*"],
  world: "MAIN",
  runAt: "document_start",
  main() {
    // Only successful page loads are authoritative. Failed cross-origin
    // resources can report status 0 in PerformanceResourceTiming.
    function noteImage(img: HTMLImageElement) {
      const sku = wbSku(),
        url = img.currentSrc || img.src;
      if (sku && img.naturalWidth && wbImageUrl(url))
        window.postMessage(
          { source: wbMarker, sku, images: [url] },
          location.origin,
        );
    }
    document.addEventListener(
      "load",
      (event) => {
        if (event.target instanceof HTMLImageElement) noteImage(event.target);
      },
      true,
    );
    for (const image of document.images) if (image.complete) noteImage(image);
    if (typeof PerformanceObserver !== "undefined") {
      const observer = new PerformanceObserver((entries) => {
        const sku = wbSku();
        if (!sku) return;
        const images: string[] = [],
          hints: string[] = [];
        for (const entry of entries.getEntries()) {
          if (!wbImageUrl(entry.name)) continue;
          const status = (entry as PerformanceResourceTiming).responseStatus;
          if (!status) hints.push(entry.name);
          else if (status >= 200 && status < 300) images.push(entry.name);
        }
        if (images.length || hints.length)
          window.postMessage(
            { source: wbMarker, sku, images, hints },
            location.origin,
          );
      });
      observer.observe({ type: "resource", buffered: true });
    }
    observePage(
      (url) => /feedbacks|\/detail(?:[/?]|$)|card\.json/i.test(url),
      (page, url, data) => {
        const request = new URL(url, location.href);
        if (!/(^|\.)(wildberries|wb|wbbasket)\.ru$/i.test(request.hostname))
          return;
        const sku = wbSku();
        if (!sku) return;
        if (/feedbacks/i.test(request.pathname + request.hostname)) {
          if (wbSku(page) !== sku) return;
          const payload = feedbackList(data);
          const imtId = request.pathname.match(/feedbacks\/v\d+\/(\d+)/)?.[1];
          if (payload.length)
            window.postMessage(
              { source: wbMarker, sku, imtId, payload },
              location.origin,
            );
        } else {
          const pathId = request.pathname.match(
            /\/(\d+)\/info\/.+card\.json/,
          )?.[1];
          if (pathId && pathId !== sku) return;
          const card = cardInfo(data, sku, pathId === sku);
          if (card)
            window.postMessage(
              { source: wbMarker, sku, card },
              location.origin,
            );
        }
      },
    );
  },
});
