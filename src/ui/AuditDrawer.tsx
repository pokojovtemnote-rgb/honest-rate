import {
  AnimatePresence,
  animate,
  m,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import { Chevron, Reveal } from "./MotionRoot";
import { productTitle } from "./productTitle";
import { LiquidButton } from "./LiquidButton";
import { SPRING_SNAPPY, SPRING_SMOOTH, SPRING_LIQUID } from "./motion";
import { smartSummary, informativeness } from "../core/smartSummary";
import { useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ScoreReport, FlawCluster } from "../types/review";
import {
  type Analysis,
  categories,
  composition,
  date,
  delta,
  freshness,
  number,
  quoteSource,
  request,
  verdict,
} from "./model";
import { Reviews } from "./Reviews";
import { SpikeChart } from "./SpikeChart";
import { Icon } from "./Icon";
function CardStats({ stats }: Pick<Analysis, "stats">) {
  if (!stats) return null;
  const { total, variant, stars } = stats;
  if (total === undefined && variant === undefined && !stars) return null;
  const fmt = (n: number) => n.toLocaleString("ru-RU");
  const share =
    total && variant !== undefined && variant <= total
      ? Math.round(((total - variant) * 1000) / total) / 10
      : null;
  return (
    <section className="cardStats">
      <h2>Вся карточка Ozon</h2>
      {total !== undefined && (
        <div className="between">
          Все отзывы <b>{fmt(total)}</b>
        </div>
      )}
      {variant !== undefined && (
        <div className="between">
          Этот вариант товара <b>{fmt(variant)}</b>
        </div>
      )}
      {share !== null && (
        <div className="between">
          Другие варианты <b>{fmt(share)}%</b>
        </div>
      )}
      {stars && (
        <div className="starsRow">
          {[5, 4, 3, 2, 1].map((n) => (
            <small key={n}>
              {n}★<br />
              {stars[n] === undefined ? "—" : fmt(stars[n])}
            </small>
          ))}
        </div>
      )}
    </section>
  );
}
function useCloudSummary({ sku, site, at }: Analysis) {
  const requestId = useRef(0);
  useEffect(() => {
    requestId.current++;
    wait(false);
    setText("");
    fail("");
  }, [sku, site, at]);
  const [busy, wait] = useState(false),
    [text, setText] = useState(""),
    [error, fail] = useState(""),
    [hint, tell] = useState(false);
  async function run() {
    const id = ++requestId.current;
    wait(true);
    fail("");
    try {
      const result = await request({
        type: "RUN_LLM_SUMMARY",
        skuId: sku,
        marketplace: site,
      });
      if (id === requestId.current && typeof result === "string")
        setText(result);
    } catch (e) {
      if (id === requestId.current)
        fail(e instanceof Error ? e.message : "Не удалось получить выжимку");
    } finally {
      if (id === requestId.current) wait(false);
    }
  }
  return { busy, text, error, hint, tell, run };
}
function Summary({
  report,
  ai,
  cloud,
}: {
  report: ScoreReport;
  ai: boolean;
  cloud: ReturnType<typeof useCloudSummary>;
}) {
  const summary = useMemo(() => smartSummary(report), [report]);
  const { busy, text, error, hint, tell, run } = cloud;
  return (
    <section className="summary">
      <h2>Краткая выжимка</h2>
      <p>{summary.verdict}</p>
      {summary.unknown > 0 && (
        <small>
          В выжимку не вошли отзывы без артикула ({summary.unknown}).
        </small>
      )}
      {(
        [
          ["Плюсы", summary.plus],
          ["Минусы", summary.minus],
        ] as const
      ).map(([label, topics]) => (
        <div className="topics" key={label}>
          <b>{label}</b>
          {topics.length ? (
            topics.map((t) => (
              <span key={t.label}>
                {t.label} · {t.count}
              </span>
            ))
          ) : (
            <small>Нет явных упоминаний</small>
          )}
        </div>
      ))}
      {!ai ? (
        <>
          <LiquidButton className="link" onClick={() => tell(!hint)}>
            Подключить облачный ИИ
            <Icon name="open" />
          </LiquidButton>
          {hint && (
            <p className="muted">
              Откройте «Честный рейтинг» в меню расширений браузера и включите
              ИИ-выжимку. Выберите сервис, укажите ключ и сохраните настройки.
            </p>
          )}
        </>
      ) : text ? (
        <div>
          {text
            .split(/\n+/)
            .filter(Boolean)
            .map((line, i) => (
              <p key={i}>
                {line.replace(/^\s*[-*]\s+/, "• ").replace(/\*\*/g, "")}
              </p>
            ))}
        </div>
      ) : (
        <LiquidButton
          className="link"
          disabled={busy}
          onClick={(event) => {
            if (event.isTrusted) void run();
          }}
        >
          {busy ? (
            <>
              <Icon name="spinner" />
              Готовим выжимку…
            </>
          ) : (
            "Усилить через ИИ"
          )}
        </LiquidButton>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
function AnimatedNumber({ report }: { report: ScoreReport }) {
  const { honestRating: end, originalRating: from } = report;
  const steps =
    end === null || from === null ? 0 : Math.round((end - from) * 10);
  const frames = Array.from({ length: Math.abs(steps) + 1 }, (_, i) =>
    i === Math.abs(steps)
      ? number(end)
      : number((from ?? 0) + (Math.sign(steps) * i) / 10),
  );
  return (
    <strong className="odometer" aria-label={"Честный рейтинг " + number(end)}>
      <m.span
        key={from + "/" + end}
        aria-hidden="true"
        initial={{ y: "0%" }}
        animate={{ y: -100 * (frames.length - 1) + "%" }}
        transition={{ duration: 0.55, ease: [0.23, 0.84, 0.25, 1] }}
      >
        {frames.map((value, i) => (
          <span key={i}>{value}</span>
        ))}
      </m.span>
    </strong>
  );
}
function Issue({ f, r }: { f: FlawCluster; r: ScoreReport }) {
  const [expanded, toggle] = useState(false);
  return (
    <div className="issue">
      <button
        className="issueRow"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        <span>{f.category}</span>
        <span className="track" title={f.percent + "% негативных отзывов"}>
          <i style={{ width: f.percent + "%" }} />
        </span>
        <small>{f.count} упом.</small>
        <Chevron expanded={expanded} />
      </button>
      <Reveal expanded={expanded}>
        <div>
          {f.quotes.map((q) => {
            const source = quoteSource([...r.reviews, ...r.probes], q);
            return (
              <blockquote key={q}>
                «{q}»
                {source && (
                  <small>
                    {source.rating}★ · {date(source.createdAt)}
                  </small>
                )}
              </blockquote>
            );
          })}
        </div>
      </Reveal>
    </div>
  );
}
function Breakdown({
  report: r,
  ozon,
}: {
  report: ScoreReport;
  ozon: boolean;
}) {
  const noLowScores =
    ozon &&
    !r.probes.length &&
    !r.reviews.some(
      (review) => review.rating <= 3 && !review.flags.includes("wrong_variant"),
    );
  const counts = useMemo(() => composition(r.reviews), [r]);
  const [active, highlight] = useState<number>();
  return (
    <>
      <section>
        <h2>Состав отзывов</h2>
        <div className="segments">
          {counts.map(
            (n, i) =>
              n > 0 && (
                <m.i
                  key={i}
                  className={"c" + i}
                  style={{ flex: n, originX: 0 }}
                  initial={{ scaleX: 0 }}
                  animate={{
                    scaleX: 1,
                    opacity: active === undefined || active === i ? 1 : 0.28,
                  }}
                  transition={{
                    scaleX: { ...SPRING_SMOOTH, delay: i * 0.025 },
                    opacity: { duration: 0.14 },
                  }}
                />
              ),
          )}
        </div>
        <div className="legend">
          {counts.map((n, i) => (
            <div
              className={"row " + (!n ? "zero" : "")}
              key={i}
              onPointerEnter={() => highlight(n ? i : undefined)}
              onPointerLeave={() => highlight(undefined)}
            >
              <i className={"c" + i} />
              {categories[i]}
              <strong>{n}</strong>
              <small>{+((n * 100) / r.reviews.length).toFixed(1)}%</small>
            </div>
          ))}
        </div>
      </section>
      <SpikeChart days={r.days} />
      <section className="issues">
        <h2>Главные проблемы товара</h2>
        {r.probes.length > 0 && (
          <p className="muted">
            Для поиска проблем дополнительно взяты отзывы с 1–3★ (
            {r.probes.length}). Они не влияют на рейтинг и выжимку.
          </p>
        )}
        {!r.flaws.length && (
          <p className="muted">
            {noLowScores
              ? `В первых ${r.reviews.length} отзывах нет негатива (нажмите «Догрузить» или отсортируйте на Ozon сначала плохие).`
              : "Повторяющихся проблем в отзывах не обнаружено."}
          </p>
        )}
        {r.flaws.map((f) => (
          <Issue key={f.category} f={f} r={r} />
        ))}
      </section>
    </>
  );
}
function AuditTabs({
  tab,
  onChange,
  clean,
  flagged,
}: {
  tab: number;
  onChange: (tab: number) => void;
  clean: number;
  flagged: number;
}) {
  const nav = useRef<HTMLElement>(null);
  const position = useMotionValue(0);
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const drag = useRef({ id: -1, start: 0, origin: 0, moved: false });

  useEffect(() => {
    const element = nav.current;
    if (!element) return;
    const measure = () => setWidth((element.clientWidth - 6) / 3);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!width || drag.current.id !== -1) return;
    if (reduced) position.jump(tab * width);
    else {
      const animation = animate(position, tab * width, SPRING_SNAPPY);
      return () => animation.stop();
    }
  }, [tab, width, position, reduced]);

  const settle = (cancelled: boolean) => {
    const pointer = drag.current;
    pointer.id = -1;
    const next = cancelled
      ? tab
      : Math.max(0, Math.min(2, Math.round(position.get() / width)));
    if (pointer.moved && !cancelled) onChange(next);
    if (reduced) position.jump(next * width);
    else animate(position, next * width, SPRING_SNAPPY);
  };

  return (
    <nav
      ref={nav}
      className="auditTabs"
      aria-label="Разделы разбора"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || !width) return;
        const button = (event.target as Element).closest("button");
        if (!button || button.dataset.tab !== String(tab)) return;
        position.stop();
        drag.current = {
          id: event.pointerId,
          start: event.clientX,
          origin: position.get(),
          moved: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const pointer = drag.current;
        if (pointer.id !== event.pointerId) return;
        const dx = event.clientX - pointer.start;
        if (Math.abs(dx) > 4) pointer.moved = true;
        if (pointer.moved)
          position.set(Math.max(0, Math.min(2 * width, pointer.origin + dx)));
      }}
      onPointerUp={(event) => {
        if (drag.current.id === event.pointerId) settle(false);
      }}
      onPointerCancel={(event) => {
        if (drag.current.id === event.pointerId) settle(true);
      }}
      onLostPointerCapture={(event) => {
        if (drag.current.id === event.pointerId) settle(true);
      }}
      onClickCapture={(event) => {
        if (event.detail && drag.current.moved) {
          event.preventDefault();
          event.stopPropagation();
          drag.current.moved = false;
        }
      }}
    >
      <m.span
        className="activePill tabPill"
        style={{ x: position, width: width || "calc((100% - 6px) / 3)" }}
      />
      {["Разбор", "Чистые", "Отсеяно"].map((name, i) => (
        <button
          key={i}
          data-tab={i}
          aria-pressed={tab === i}
          onClick={() => onChange(i)}
        >
          <span>{name}</span>
          {i > 0 && <small>{i === 1 ? clean : flagged}</small>}
        </button>
      ))}
    </nav>
  );
}
interface Props {
  data: Analysis;
  open: boolean;
  ai: boolean;
  close: () => void;
  refresh: () => void;
  progress: number;
  load: () => void;
  notice: string;
}
export function AuditDrawer({
  data,
  open,
  ai,
  close,
  refresh,
  progress,
  load,
  notice,
}: Props) {
  const cloud = useCloudSummary(data);
  const [tab, setTab] = useState(0),
    [, tick] = useState(0);
  const panel = useRef<HTMLElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    panel.current?.focus({ preventScroll: true });
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, [open]);

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [tab]);

  const r = open ? data.report : undefined,
    valid = r && r.reviews.length > 0;
  const clean = useMemo(
    () =>
      r?.reviews
        .filter((x) => !x.flags.length)
        .map((row) => ({ row, value: informativeness(row) }))
        .sort((a, b) => b.value - a.value || b.row.weight - a.row.weight)
        .map((x) => x.row) ?? [],
    [r],
  );
  const flagged = useMemo(
    () => r?.reviews.filter((x) => x.flags.length) ?? [],
    [r],
  );
  const ozon = data.site === "ozon";
  const count = r?.reviews.length ?? data.count ?? 0;
  const word = new Intl.PluralRules("ru").select(count);
  const more = (
    <LiquidButton className="btn" onClick={load}>
      {progress ? (
        <>
          <Icon name="stop" />
          <span>
            {progress < 0 ? "Ищем отзывы" : "Догружаем " + progress + "/6"} ·{" "}
            {count}{" "}
            {word === "one" ? "отзыв" : word === "few" ? "отзыва" : "отзывов"}
          </span>{" "}
          Остановить
        </>
      ) : (
        <>
          <Icon name="down" />
          {ozon ? "Догрузить" : "Проскроллить к отзывам"}
        </>
      )}
    </LiquidButton>
  );
  const title = data.title
    ? productTitle(ozon ? "Ozon" : "Wildberries", data.title)
    : data.sku === "?"
      ? "Карточка товара"
      : "Артикул #" + data.sku;
  return (
    <AnimatePresence>
      {open && (
        <div className={"overlay" + (progress ? " collecting" : "")}>
          <m.div
            className="shade"
            onClick={close}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          />
          <m.aside
            className="glass"
            initial={{ x: 34, opacity: 0, scale: 0.98 }}
            animate={{ x: 0, opacity: 1, scale: 1 }}
            exit={{ x: 34, opacity: 0, scale: 0.98 }}
            transition={SPRING_SMOOTH}
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-label="Разбор отзывов"
          >
            <header className="row">
              <b className="tag">{ozon ? "OZON" : "WB"}</b>
              <strong title={title}>{title}</strong>
              <LiquidButton aria-label="Закрыть" onClick={close}>
                <Icon name="close" />
              </LiquidButton>
            </header>
            {valid && (
              <>
                <div className={"hero between " + r.verdict}>
                  <div className="row scores">
                    <div>
                      <small>Витрина</small>
                      <span>{number(r.originalRating)}</span>
                    </div>
                    <Icon name="arrow" />
                    <div>
                      <small>Честный рейтинг</small>
                      <div className="row">
                        <AnimatedNumber report={r} />
                        {r.delta !== null && (
                          <m.b
                            key={r.delta}
                            className="tone"
                            initial={{ scale: 0.72, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ ...SPRING_SNAPPY, delay: 0.23 }}
                          >
                            {delta(r.delta)}
                          </m.b>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="judgement">
                    <b
                      className="tone"
                      title="Оценка по признакам в отзывах. Аномалия сама по себе не доказывает накрутку."
                    >
                      {ozon && r.reviews.length < 10
                        ? "Мало данных"
                        : verdict(r)}
                    </b>
                    <small>
                      Доверие {r.trustScore}% · Проверено {r.reviews.length}
                    </small>
                  </div>
                </div>
                {ozon && r.reviews.length < 30 && (
                  <div className="hint">
                    Найдено {r.reviews.length} · Прокрутите к отзывам или
                    нажмите «Догрузить»
                  </div>
                )}
                <AuditTabs
                  tab={tab}
                  onChange={setTab}
                  clean={clean.length}
                  flagged={flagged.length}
                />
              </>
            )}
            <m.div layoutScroll className="scroll" ref={scroll}>
              {notice && (
                <p role="status" className="note">
                  {notice}
                </p>
              )}
              {data.error && (
                <p role="alert" className="note">
                  {data.error}
                </p>
              )}
              {ozon && !valid && <CardStats stats={data.stats} />}
              {!valid ? (
                <section className="empty">
                  <h2>{data.loading ? "Собираем отзывы…" : "Нет данных"}</h2>
                  <p>
                    {ozon
                      ? "Откройте отзывы о товаре. Оценка обновится по мере прокрутки."
                      : "Прокрутите страницу к отзывам. Если они уже видны, повторите запрос."}
                  </p>
                  <div className="row">
                    <LiquidButton
                      className="btn"
                      disabled={data.loading}
                      onClick={refresh}
                    >
                      Повторить запрос
                    </LiquidButton>
                    {more}
                  </div>
                </section>
              ) : (
                <m.div
                  className="pane"
                  key={tab}
                  initial={tab === 0 ? { opacity: 0, y: 6 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                >
                  {tab === 0 ? (
                    <>
                      {ozon && <CardStats stats={data.stats} />}
                      <Summary report={r} ai={ai} cloud={cloud} />
                      <Breakdown report={r} ozon={ozon} />
                    </>
                  ) : (
                    <Reviews
                      flagged={tab === 2}
                      rows={tab === 2 ? flagged : clean}
                    />
                  )}
                </m.div>
              )}
            </m.div>
            <footer className="between">
              <small hidden={!!progress} title={data.source}>
                {data.loading
                  ? "Собираем отзывы…"
                  : data.cached
                    ? "Из кэша"
                    : data.source || "Нет данных"}
                {data.at ? " · " + freshness(data.at) : ""}
              </small>
              {valid && (
                <div className="row">
                  {ozon && more}
                  <LiquidButton
                    className="btn"
                    aria-label="Обновить анализ"
                    hidden={!!progress}
                    disabled={data.loading}
                    onClick={refresh}
                  >
                    <Icon name="refresh" />
                    {!ozon && "Обновить анализ"}
                  </LiquidButton>
                </div>
              )}
            </footer>
          </m.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
