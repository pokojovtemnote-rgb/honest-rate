import { m } from "motion/react";
import { SPRING_SMOOTH } from "./motion";
import { useMemo, useState, useLayoutEffect, useRef } from "react";
import type { DayBucket } from "../types/review";
import { median } from "../core/scoring";
import { date } from "./model";
export function chartDays(input: DayBucket[]) {
  const sparse =
    input.length >= 2 &&
    Date.parse(input.at(-1)!.date) - Date.parse(input[0]!.date) > 60 * 86400000;
  return {
    sparse,
    days: sparse ? input.filter((d) => d.fiveStars || d.burst) : input,
  };
}
export function SpikeChart({ days: input }: { days: DayBucket[] }) {
  const { days, sparse } = useMemo(() => chartDays(input), [input]);
  const [hover, setHover] = useState<number>();
  const box = useRef<HTMLDivElement>(null);
  const [size, resize] = useState(380);
  const { active, mid, max, peak } = useMemo(() => {
    const active = days.map((d) => d.fiveStars).filter(Boolean);
    const mid = active.length ? median(active) : 0;
    const max = active.reduce((a, b) => Math.max(a, b), 1);
    const peak = days.reduce<DayBucket | undefined>(
      (best, d) => (d.burst && d.fiveStars > (best?.fiveStars ?? 0) ? d : best),
      undefined,
    );
    return { active, mid, max, peak };
  }, [days]);
  const height = (n: number) => (n ? Math.max(5, (n / max) * 65) : 0);
  const insufficient = input.length < 3 || !active.length;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth) resize(el.clientWidth);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [insufficient]);
  const width =
    sparse && days.length < 9
      ? Math.min(size, Math.max(108, days.length * 42))
      : Math.max(size, days.length * 9);
  const step = width / Math.max(1, days.length);
  const bar = Math.min(22, Math.max(6, step * 0.73));
  const current = days[hover ?? -1] ?? peak;
  const bars = useMemo(
    () =>
      days.map((d, i) => (
        <g
          key={d.date}
          onPointerEnter={() => setHover(i)}
          onFocus={() => setHover(i)}
          onBlur={() => setHover(undefined)}
          tabIndex={0}
          aria-label={date(d.date) + " — " + d.fiveStars + " пятёрок"}
        >
          <rect
            x={step * i}
            y="0"
            height="88"
            width={step}
            fill="transparent"
          />
          {d.fiveStars > 0 && (
            <m.rect
              className="bar"
              x={step * (i + 0.5) - bar / 2}
              width={bar}
              rx="3"
              y={83 - height(d.fiveStars)}
              height={height(d.fiveStars)}
              style={{ originY: 1 }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{
                ...SPRING_SMOOTH,
                delay: Math.min(i * 0.008, 0.15),
              }}
              fill={d.burst ? "#ff9188" : "#b7d9fa"}
            />
          )}
        </g>
      )),
    [days, step, bar, max],
  );
  return (
    <section>
      <div className="between chartHead">
        <h2>{sparse ? "5★ · активные дни" : "Динамика 5★ по дням"}</h2>
        {!insufficient && (
          <small>
            {current ? (
              <>
                {date(current.date)} · {current.fiveStars} × 5★
                <br />
                <span className={current.burst ? "anomaly" : ""}>
                  {current.burst ? "Аномалия" : "Норма"} · ×
                  {(current.fiveStars / mid).toFixed(1)} к медиане
                </span>
              </>
            ) : (
              "Наведите на столбик"
            )}
          </small>
        )}
      </div>
      {insufficient ? (
        <p className="muted">Недостаточно данных для графика пятёрок.</p>
      ) : (
        <div ref={box} className="graph">
          {sparse && (
            <small>
              {date(days[0]!.date)} — {date(days.at(-1)!.date)} · без дней с
              нулём пятёрок
            </small>
          )}
          <svg
            className="chart"
            style={{ display: "block", marginInline: "auto" }}
            width={width}
            height={sparse ? 90 : 107}
            role="img"
            aria-label="Количество пятёрок по дням"
            onPointerLeave={() => setHover(undefined)}
          >
            {hover !== undefined && days[hover] && (
              <line
                pointerEvents="none"
                stroke="#ffffff99"
                x1={step * (hover + 0.5)}
                x2={step * (hover + 0.5)}
                y1={2}
                y2={86}
              />
            )}
            {bars}
            <g pointerEvents="none">
              <path
                d={"M0 " + (83 - height(mid)) + "h" + width}
                stroke="#b6bbca"
                strokeDasharray="3 4"
              />
              <text
                x={width - 2}
                y={78 - height(mid)}
                textAnchor="end"
                stroke="#1b1c22"
                strokeWidth="3"
                paintOrder="stroke"
              >
                медиана {mid}
              </text>
              {!sparse && (
                <text x="0" y="101">
                  {date(days[0]!.date)}
                </text>
              )}
              {!sparse && (
                <text x={width - 1} y="101" textAnchor="end">
                  {date(days.at(-1)!.date)}
                </text>
              )}
            </g>
          </svg>
        </div>
      )}
    </section>
  );
}
