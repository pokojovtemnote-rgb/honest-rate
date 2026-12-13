import { createOzonTitleReader } from "./productTitle";
import { MotionRoot } from "./MotionRoot";
import { rememberPhoto } from "../adapters/wbPhotos";
import { pagingClient } from "../adapters/pagination";
import {
  selectedVariant,
  pageStats,
  ozonMeta,
  type OzonMeta,
} from "../adapters/ozonMeta";
import { createRoot, type Root } from "react-dom/client";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import {
  captureWbResources,
  collectWbImages,
  wbPage,
  wbSku,
  wbMarker,
  wbReview,
  wbDom,
  wbCards,
} from "../adapters/wildberries";
import {
  lowScorePage,
  marker,
  domReviews,
  ozonPage,
  ozonReview,
  ozonSku,
  startLoading,
} from "../adapters/ozon";
import { observeUrl, rating } from "../adapters/common";
import { obj, str, list } from "../core/json";
import { isReport } from "../storage/settings";
import type { Review } from "../types/review";
import { type Analysis, type Site, request } from "./model";
import { FloatingBadge } from "./FloatingBadge";
import { AuditDrawer } from "./AuditDrawer";

export async function mountAnalysis(ctx: ContentScriptContext, site: Site) {
  const ozon = site === "ozon";
  const owners = new WeakMap<Element, { sku: string; id: string }>();
  let root: Root | undefined,
    enabled: boolean | undefined,
    ai = false,
    open = false;
  let active: ReturnType<typeof session> | undefined;
  let action: ReturnType<typeof startLoading> | undefined,
    progress = 0,
    notice = "";
  const currentSku = () =>
    ozon
      ? location.pathname.startsWith("/product/")
        ? ozonSku() || ozonPage().skuId || "?"
        : ""
      : wbSku();
  const ozonTitle = createOzonTitleReader();
  function popupTitle() {
    if (!active) return "";
    if (!ozon) return active.data.title || document.title;
    const sku = ozonSku();
    if (!sku || sku !== active.data.sku) return "";
    return ozonTitle(
      sku,
      document.querySelector("h1")?.textContent ?? "",
      document.title,
    );
  }
  function draw() {
    if (ozon) popupTitle();
    if (!root) return;
    if (!active || enabled === false) {
      root.render(null);
      return;
    }
    const { data, refresh } = active;
    root.render(
      <MotionRoot key={data.sku}>
        <FloatingBadge
          data={data}
          hidden={open}
          retry={refresh}
          open={() => {
            open = true;
            draw();
          }}
        />
        <AuditDrawer
          data={data}
          ai={ai}
          open={open}
          close={close}
          refresh={refresh}
          progress={progress}
          load={load}
          notice={notice}
        />
      </MotionRoot>,
    );
  }
  function stop() {
    action?.cancel();
    action = undefined;
    progress = 0;
  }
  function close() {
    open = false;
    stop();
    draw();
  }
  async function load() {
    if (action) {
      stop();
      draw();
      return;
    }
    notice = "";
    if (!ozon) {
      const block = document.querySelector(
        wbCards +
          ',#comments,.product-page__reviews,[data-link*="feedback"],[href*="/feedbacks"],[class*="productReview"]',
      );
      if (block)
        block.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
          block: "center",
        });
      else
        notice =
          "Раздел отзывов ещё не появился. Проверьте, открылась ли карточка.";
      draw();
      return;
    }
    if (!active) return;
    const task = active.more((i) => {
      progress = i || -1;
      draw();
    });
    action = task;
    try {
      if (!(await task.finished) && action === task)
        notice = "Откройте раздел отзывов на странице Ozon.";
    } catch {
      if (task === action) notice = "Не удалось прокрутить отзывы.";
    } finally {
      if (task === action) {
        stop();
        active?.scan();
        draw();
      }
    }
  }

  // All asynchronous work belongs to a single visit, even on A → B → A.
  function session(sku: string, previousTitle?: string) {
    const data: Analysis = { site, sku, title: "", loading: true };
    const rows = new Map<string, Review>();
    const known = new Set<string>();
    const probes = new Map<string, Review>();
    const pager = pagingClient(sku, (packet, probe) =>
      ingest(obj(packet), probe),
    );
    let currentVariant = "";
    let automatic: ReturnType<typeof pager.start> | undefined,
      autoTimer = 0;
    function more(update: (i: number) => void) {
      clearTimeout(autoTimer);
      automatic?.cancel();
      return pager.start(false, update);
    }
    function metadata(meta: OzonMeta) {
      const { total, variant, stars, nextPage } = meta;
      if (nextPage) pager.setCursor(nextPage);
      if (total === undefined && variant === undefined && !stars) return;
      const prev = data.stats;
      const stats = { ...prev };
      if (total !== undefined) stats.total = total;
      if (variant !== undefined) stats.variant = variant;
      if (stars) stats.stars = { ...stats.stars, ...stars };
      if (JSON.stringify(prev) !== JSON.stringify(stats)) {
        data.stats = stats;
        draw();
      }
    }
    function ingest(packet: Record<string, unknown>, probe: boolean) {
      if (stale()) return;
      if (!probe) metadata(ozonMeta({ webListReviews: obj(packet.meta) }));
      const before = average;
      if (!probe) average = rating(packet.marketplaceRating, average);
      let added = false;
      for (const value of list(packet.payload)) {
        const row = ozonReview(value);
        if (!row) continue;
        if (probe) {
          if (row.rating > 3 || rows.has(row.id) || known.has(row.id)) continue;
          probes.set(row.id, { ...row, sampleType: "negative_probe" });
        } else {
          const old = rows.get(row.id);
          if (old) {
            row.skuId ||= old.skuId;
            row.variantLabel ||= old.variantLabel;
            if (old.photos.length > row.photos.length) {
              row.photos = old.photos;
              row.hasPhotos = true;
            }
          }
          rows.set(row.id, row);
          probes.delete(row.id);
        }
        added = true;
      }
      if ((added || before !== average) && (rows.size || known.size))
        publish("Ответ Ozon");
    }
    const oldHeading = document.querySelector("h1");
    let disposed = false,
      started = false,
      timer = 0,
      scanTimer = 0,
      fetchTimer = 0,
      revision = 0,
      attempt = 0;
    let captured = "",
      imtId = "",
      cardTitle = "",
      average: number | null = null,
      source = "",
      direct = false;
    let lastPageRating: number | null = null,
      lastPageId = "";
    const stale = () => disposed || ctx.isInvalid || sku !== currentSku();
    function pageInfo() {
      const p = ozon ? ozonPage() : wbPage(sku);
      if (
        previousTitle &&
        p.title === previousTitle &&
        oldHeading === document.querySelector("h1")
      ) {
        p.title = "";
        p.marketplaceRating = null;
        if ("imtId" in p) p.imtId = "";
      }
      return p;
    }
    function fail(e: unknown) {
      data.error = e instanceof Error ? e.message : "Ошибка анализа";
      data.loading = false;
      draw();
    }
    async function calculate(force = false) {
      if (stale() || (!rows.size && !known.size) || !enabled) return;
      const id = ++revision;
      try {
        const report = await request({
          type: "SCORE_ROWS",
          marketplace: site,
          skuId: sku,
          marketplaceRating: average,
          reviews: [...rows.values(), ...probes.values()],
          variant: currentVariant,
          force,
        });
        if (stale() || id !== revision) return;
        if (!isReport(report, sku)) throw Error("Получен неполный отчёт");
        Object.assign(data, {
          report,
          source,
          count: report.reviews.length,
          loading: false,
          cached: false,
          at: Date.now(),
          error: undefined,
        });
        draw();
      } catch (e) {
        if (!stale() && id === revision) fail(e);
      }
    }
    function publish(origin: string) {
      source = origin;
      data.count = rows.size;
      if (!data.report) data.loading = true;
      draw();
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        void calculate();
      }, 100);
    }
    function scan() {
      if (stale()) return;
      const page = pageInfo();
      if (ozon) {
        const stats = pageStats();
        metadata(stats);
        if (stats.average && stats.average !== average) {
          average = stats.average;
          if (rows.size) publish(source);
        }
        const current = selectedVariant(page.title);
        if (current !== currentVariant) {
          currentVariant = current;
          if (rows.size || known.size) publish(source);
        }
      }
      if (
        "imtId" in page &&
        typeof page.imtId === "string" &&
        page.imtId &&
        lastPageId !== page.imtId
      ) {
        lastPageId = page.imtId;
        if (attempt && !direct && !captured && !data.cached) void fetchDirect();
      }
      const title = cardTitle || page.title;
      if (title && title !== data.title) {
        data.title = title;
        draw();
      }
      const before = average;
      if (page.marketplaceRating !== lastPageRating) {
        lastPageRating = page.marketplaceRating;
        average = lastPageRating ?? average;
      }
      if (!ozon) {
        const { changed, enriched } = collectWbImages(rows);
        if (enriched) publish(source);
        else if (changed) draw();
      }
      if (!direct) {
        const batch = ozon ? domReviews(sku, owners) : wbDom(sku, owners);
        const negative = ozon && lowScorePage(new URL(location.href));
        let added = false;
        for (const row of batch) {
          if (negative) {
            if (
              row.rating <= 3 &&
              !known.has(row.id) &&
              !rows.has(row.id) &&
              !probes.has(row.id)
            ) {
              probes.set(row.id, { ...row, sampleType: "negative_probe" });
              added = true;
            }
            continue;
          }
          const existing = rows.get(row.id);
          if (existing && row.photos.length > existing.photos.length) {
            existing.photos = row.photos;
            existing.hasPhotos = true;
            added = true;
          }
          if (!rows.has(row.id) && !known.has(row.id)) {
            probes.delete(row.id);
            rows.set(row.id, row);
            added = true;
          }
        }
        if (added) {
          publish("Отзывы на странице");
          return;
        }
      }
      if (before !== average && rows.size) publish(source);
    }
    async function fetchDirect(force = false) {
      clearTimeout(fetchTimer);
      if (stale() || ozon || !enabled || (!force && direct)) return;
      const id = ++attempt;
      try {
        const result = obj(
          await request({
            type: "FETCH_WB_DATA",
            ...pageInfo(),
            skuId: sku,
            interceptedId: captured,
          }),
        );
        if (stale() || attempt !== id) return;
        if (result.title && !cardTitle) data.title = str(result.title);
        imtId = str(result.imtId, imtId);
        average = rating(result.marketplaceRating, average);
        const reviews = list(result.reviews)
          .map(wbReview)
          .filter((r) => r !== undefined);
        if (reviews.length) {
          if (!direct || force) rows.clear();
          direct = true;
          for (const row of reviews) rows.set(row.id, row);
          collectWbImages(rows);
          source = str(result.source, "API Wildberries");
          data.count = rows.size;
          draw();
          clearTimeout(timer);
          await calculate(true);
        } else if (!rows.size)
          fail(Error(str(result.source, "WB · нет отзывов")));
        else {
          data.loading = false;
          draw();
        }
      } catch (e) {
        if (!stale() && attempt === id) {
          if (!rows.size || force) fail(e);
          else {
            data.loading = false;
            draw();
          }
        }
      }
    }
    function receive(e: MessageEvent<unknown>) {
      if (stale()) return;
      if (ozon) {
        const packet = obj(e.data);
        if (packet.url && ozonSku(str(packet.url)) !== ozonSku()) return;
        ingest(packet, packet.probe === true);
        return;
      }
      const packet = obj(e.data);
      if (packet.sku !== sku) return;
      if (Array.isArray(packet.images)) {
        let changed = false;
        for (const value of list(packet.images))
          if (rememberPhoto(str(value))) changed = true;
        for (const hint of list(packet.hints))
          if (rememberPhoto(str(hint), false)) changed = true;
        if (changed) draw();
        return;
      }
      const card = obj(packet.card);
      if (card.skuId === sku) {
        const id = str(card.imtId);
        if (/^\d+$/.test(id) && id !== captured) {
          captured = imtId = id;
          if (started && !direct && !data.cached && attempt) void fetchDirect();
        }
        cardTitle = str(card.title, cardTitle);
        data.title = cardTitle || data.title;
        const next = rating(card.marketplaceRating, average);
        if (next !== average && rows.size) publish(source);
        average = next;
        draw();
      }
      const reviews = list(packet.payload)
        .map(wbReview)
        .filter((r) => r !== undefined);
      if (!reviews.length || (imtId && packet.imtId && packet.imtId !== imtId))
        return;
      if (!direct) rows.clear();
      direct = true;
      attempt++;
      clearTimeout(fetchTimer);
      for (const r of reviews) rows.set(r.id, r);
      collectWbImages(rows);
      publish("Ответ Wildberries");
    }
    const observer = new MutationObserver(() => {
      if (!scanTimer)
        scanTimer = window.setTimeout(() => {
          scanTimer = 0;
          scan();
        }, 260);
    });
    async function start() {
      if (started || !enabled) return;
      started = true;
      if (!ozon) captureWbResources();
      if (rows.size && !timer) publish(source);
      observer.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: [
          "data-review-id",
          "data-review-uuid",
          "data-rating",
          "data-feedback-id",
          "data-imt-id",
          "data-state",
          "src",
          "data-src",
          "srcset",
        ],
      });
      if (!/^\d+$/.test(sku)) {
        fail(Error("Не удалось определить артикул"));
        return;
      }
      scan();
      if (ozon)
        autoTimer = window.setTimeout(() => {
          if (stale() || action || data.error) return;
          automatic = pager.start(true, () => {
            data.source = "Загружаем страницы Ozon";
            draw();
          });
          void automatic.finished
            .then((ok) => {
              if (!stale() && !action) {
                data.source = source;
                if (!ok) scan();
                draw();
              }
            })
            .catch(() => false);
        }, 950);
      try {
        const entry = obj(
          await request({ type: "GET_ENTRY", marketplace: site, skuId: sku }),
        );
        if (stale()) return;
        if (rows.size && !timer && !data.report) publish(source);
        if (
          isReport(entry.report, sku) &&
          entry.report.reviews.length &&
          !direct
        ) {
          for (const r of entry.report.reviews) known.add(r.id);
          if (
            [...rows.keys()].every((id) => known.has(id)) &&
            source !== "Ответ Ozon"
          ) {
            clearTimeout(timer);
            if (!ozon) {
              for (const review of entry.report.reviews)
                rows.set(review.id, { ...review });
              if (collectWbImages(rows).enriched) publish(source);
            }
            Object.assign(data, {
              report: entry.report,
              count: entry.report.reviews.length,
              cached: true,
              at: Number(entry.at),
              source: "Локальный кэш",
              loading: false,
            });
            average = average ?? entry.report.originalRating;
            draw();
            return;
          }
        }
      } catch (e) {
        if (!stale()) fail(e);
      }
      if (stale()) return;
      const nav = performance.getEntriesByType("navigation")[0];
      if (
        nav instanceof PerformanceNavigationTiming &&
        nav.responseStatus >= 400 &&
        nav.name === location.href &&
        !rows.size
      ) {
        data.error = "Страница · HTTP " + nav.responseStatus;
        draw();
      }
      if (!ozon && !direct && !attempt)
        fetchTimer = window.setTimeout(() => void fetchDirect(), 250);
      else if (ozon && !rows.size)
        fetchTimer = window.setTimeout(() => {
          if (!rows.size) {
            data.loading = false;
            data.source = "Ожидаем отзывы Ozon";
            draw();
          }
        }, 900);
    }
    function refresh() {
      if (sku === "?") {
        navigate();
        notice = "Не удалось прочитать артикул. Дождитесь загрузки карточки.";
        draw();
        return;
      }
      notice = "";
      data.loading = true;
      data.error = undefined;
      draw();
      scan();
      if (!ozon) void fetchDirect(true);
      else if (rows.size) void calculate(true);
      else {
        data.loading = false;
        notice = "Прокрутите страницу к отзывам.";
        draw();
      }
    }
    function dispose() {
      disposed = true;
      clearTimeout(autoTimer);
      automatic?.cancel();
      observer.disconnect();
      for (const t of [timer, scanTimer, fetchTimer]) clearTimeout(t);
    }
    return { data, start, refresh, receive, dispose, scan, more };
  }
  function navigate() {
    const sku = enabled === false ? "" : currentSku();
    if ((active?.data.sku ?? "") === sku) return;
    const previous = active?.data.title;
    active?.dispose();
    stop();
    open = false;
    notice = "";
    active = sku ? session(sku, previous) : undefined;
    draw();
    void active?.start();
  }
  function status(value: unknown) {
    const state = obj(value);
    ai = state.ai === true;
    enabled = state.enabled === true;
    navigate();
    void active?.start();
    draw();
  }
  ctx.addEventListener(window, "message", (e: MessageEvent<unknown>) => {
    if (
      e.source !== window ||
      e.origin !== location.origin ||
      obj(e.data).source !== (ozon ? marker : wbMarker)
    )
      return;
    navigate();
    active?.receive(e);
  });
  ctx.onInvalidated(observeUrl(navigate));
  ctx.addEventListener(
    window,
    "keydown",
    (e) => {
      if (
        e instanceof KeyboardEvent &&
        e.key === "Escape" &&
        open &&
        root &&
        !ui.shadow.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    },
    true,
  );
  const message = (
    raw: unknown,
    _sender: chrome.runtime.MessageSender,
    reply: (result: unknown) => void,
  ) => {
    const m = obj(raw);
    if (m.type === "STATUS_CHANGED") status(m);
    if (m.type === "OPEN_AUDIT" || m.type === "PRODUCT_STATUS") {
      navigate();
      if (m.type === "OPEN_AUDIT" && active) {
        open = true;
        draw();
      }
      reply({
        opened: open,
        title: popupTitle(),
        sku: active?.data.sku,
        url: location.href,
      });
    }
  };
  chrome.runtime.onMessage.addListener(message);
  ctx.onInvalidated(() => {
    active?.dispose();
    stop();
    chrome.runtime.onMessage.removeListener(message);
  });
  navigate();
  void request({ type: "STATUS" })
    .then(status)
    .catch(() => status({ enabled: true }));
  if (!document.documentElement)
    await new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (document.documentElement) {
          observer.disconnect();
          resolve();
        }
      });
      observer.observe(document, { childList: true });
      ctx.onInvalidated(() => observer.disconnect());
    });
  if (ctx.isInvalid) return;
  const ui = await createShadowRootUi(ctx, {
    name: "honest-rate",
    position: "inline",
    anchor: "html",
    isolateEvents: ["click", "mousedown", "mouseup"],
    onMount(container) {
      root = createRoot(container);
      draw();
      return root;
    },
    onRemove(mounted) {
      mounted?.unmount();
      root = undefined;
    },
  });
  if (ctx.isInvalid) return;
  ui.mount();
  const repair = new MutationObserver(() => {
    if (ctx.isValid && !ui.shadowHost.isConnected && document.documentElement)
      document.documentElement.append(ui.shadowHost);
  });
  repair.observe(document.documentElement, { childList: true });
  ctx.onInvalidated(() => repair.disconnect());
}
