import { animate, m, useMotionValue, useReducedMotion } from "motion/react";
import { SPRING_LIQUID, SPRING_SNAPPY } from "./motion";
import { LiquidButton } from "./LiquidButton";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { type Analysis, delta, number } from "./model";
function clamp(value: number) {
  return Math.min(Math.max(12, innerHeight - 64), Math.max(12, value));
}
function initialPosition() {
  try {
    return clamp(Number(sessionStorage.getItem("honest-rate-y")) || 20);
  } catch {
    return 20;
  }
}
export function FloatingBadge({
  data,
  open,
  hidden,
  retry,
}: {
  data: Analysis;
  open: () => void;
  hidden: boolean;
  retry: () => void;
}) {
  const [start] = useState(initialPosition);
  const y = useMotionValue(-start);
  const reduced = useReducedMotion();
  const drag = useRef({ id: -1, y: 0, bottom: 0, moved: false });
  const [mini, fold] = useState(false);
  const r = data.report,
    n = data.count || r?.reviews.length || 0;
  const small = mini && !!r;
  const state = small
    ? "small"
    : data.loading
      ? "loading"
      : r
        ? "ready"
        : "empty";

  useEffect(() => {
    const resize = () => y.jump(-clamp(-y.get()));
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      y.stop();
    };
  }, [y]);

  function settle(cancelled: boolean) {
    const d = drag.current;
    d.id = -1;
    const target = clamp(cancelled ? d.bottom : -y.get());
    if (reduced) y.jump(-target);
    else animate(y, -target, SPRING_SNAPPY);
    if (!d.moved || cancelled) return;
    try {
      sessionStorage.setItem("honest-rate-y", String(target));
    } catch {
      // The current position still works when storage is disabled.
      return;
    }
  }

  return (
    <m.div
      className="badgeAnchor"
      hidden={hidden}
      style={{ y }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        y.stop();
        drag.current = {
          id: e.pointerId,
          y: e.clientY,
          bottom: -y.get(),
          moved: false,
        };
        const target =
          (e.target as Element).closest("button") ?? e.currentTarget;
        target.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d.id !== e.pointerId) return;
        const dy = d.y - e.clientY;
        if (Math.abs(dy) > 5) d.moved = true;
        if (!d.moved) return;
        const next = d.bottom + dy,
          edge = clamp(next);
        y.set(-edge - (reduced ? 0 : 7 * Math.tanh((next - edge) / 45)));
      }}
      onPointerUp={(e) => {
        if (drag.current.id === e.pointerId) settle(false);
      }}
      onPointerCancel={(e) => {
        if (drag.current.id === e.pointerId) settle(true);
      }}
      onLostPointerCapture={(e) => {
        if (drag.current.id === e.pointerId) settle(true);
      }}
      onClickCapture={(e) => {
        if (e.detail && drag.current.moved) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <m.div
        layout
        layoutDependency={
          hidden ? "hidden" : [state, n, r?.filteredPercent].join(":")
        }
        transition={SPRING_LIQUID}
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        style={{ borderRadius: 28 }}
        className={"glass badge row " + (r?.verdict ?? "") + " " + state}
      >
        <m.button
          layout="position"
          layoutDependency={hidden ? "hidden" : state}
          transition={SPRING_LIQUID}
          className="badgeMain"
          onClick={() => (small ? fold(false) : open())}
          aria-label={small ? "Развернуть" : "Открыть разбор отзывов"}
          title="Честный рейтинг"
        >
          <m.span
            className="row"
            key={state}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
          >
            {data.loading && !small ? (
              <>
                <i className="dot" />
                {n ? "Считаем отзывы · " + n : "Собираем отзывы…"}
              </>
            ) : !r ? (
              <>
                <Icon name="info" />
                {data.site === "ozon" && !data.error
                  ? "Прокрутите к отзывам"
                  : "Нет данных"}
              </>
            ) : (
              <>
                <i className="dot" />
                {!small && (
                  <>
                    <span className={(r.delta ?? 0) <= -0.3 ? "strike" : ""}>
                      {number(r.originalRating)}
                    </span>
                    <Icon name="arrow" />
                  </>
                )}
                <strong>{number(r.honestRating)}</strong>
                {!small && (
                  <>
                    {r.delta !== null && (
                      <b className="tone">{delta(r.delta)}</b>
                    )}
                    <span className="fact">
                      {data.site === "ozon" && n < 30
                        ? "Найдено " + n
                        : r.filteredPercent
                          ? r.filteredPercent + "% отсеяно"
                          : "Чисто"}
                    </span>
                  </>
                )}
              </>
            )}
          </m.span>
        </m.button>
        {r
          ? !small && (
              <LiquidButton
                className="collapse"
                aria-label="Свернуть"
                onClick={() => fold(true)}
              >
                <Icon name="minus" />
              </LiquidButton>
            )
          : !data.loading && (
              <LiquidButton onClick={data.site === "ozon" ? open : retry}>
                {data.site === "ozon" ? "Разбор" : "Повторить"}
              </LiquidButton>
            )}
      </m.div>
    </m.div>
  );
}
