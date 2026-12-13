import { LayoutGroup, m } from "motion/react";
import { SPRING_SNAPPY } from "./motion";
import { LiquidButton } from "./LiquidButton";
import { PhotoGallery } from "./PhotoGallery";
import { useState } from "react";
import type { ScoredReview } from "../types/review";
import { date, reasons, selected, type Filter } from "./model";
import { Icon } from "./Icon";
const clean: [Filter, string][] = [
  ["all", "Все"],
  ["low", "1–3★"],
  ["high", "4–5★"],
  ["photos", "С фото"],
];
const rejected: [Filter, string][] = [
  ["all", "Все"],
  ["wrong_variant", "Склейка"],
  ["empty_praise", "Пустышки"],
  ["burst_anomaly", "Всплеск"],
  ["duplicate_template", "Клоны"],
];
export function Reviews({
  rows,
  flagged,
}: {
  rows: ScoredReview[];
  flagged: boolean;
}) {
  const [filter, choose] = useState<Filter>("all"),
    [limit, show] = useState(25);
  const results = selected(rows, filter);
  return (
    <>
      <LayoutGroup
        id={
          flagged ? "honest-rate-filtered-filters" : "honest-rate-clean-filters"
        }
      >
        <div className="filters row">
          {(flagged ? rejected : clean).map(([id, title]) => (
            <m.button
              className="filterButton"
              whileTap="pressed"
              key={id}
              aria-pressed={id === filter}
              onClick={() => {
                choose(id);
                show(25);
              }}
            >
              {id === filter && (
                <m.span
                  className="activePill"
                  aria-hidden="true"
                  style={{ borderRadius: 20 }}
                  layoutId={
                    flagged
                      ? "honest-rate-filtered-filter"
                      : "honest-rate-clean-filter"
                  }
                  transition={SPRING_SNAPPY}
                />
              )}
              <m.span
                className="filterLabel"
                variants={{ pressed: { scale: 0.965 } }}
                transition={SPRING_SNAPPY}
              >
                {title}
              </m.span>
            </m.button>
          ))}
        </div>
      </LayoutGroup>
      <m.div
        className="reviewList"
        key={filter}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.17, ease: "easeOut" }}
      >
        {flagged && (
          <p className="note">
            Чужие артикулы исключены. Остальные отмеченные отзывы учитываются с
            меньшим весом.
          </p>
        )}
        {!results.length && (
          <section className="muted">Нет отзывов с таким фильтром.</section>
        )}
        {results.slice(0, limit).map((r) => (
          <article key={r.id}>
            <div className="row reviewHead">
              <b className="stars" aria-label={r.rating + " из 5"}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className={n <= r.rating ? "filled" : ""}>
                    <Icon name="star" />
                  </span>
                ))}
              </b>
              {r.hasPhotos && !r.photos.length && (
                <small className="tag">
                  <Icon name="photo" />
                  Фото
                </small>
              )}
              {r.flags.map((f) => (
                <b
                  className={"tone " + f}
                  key={f}
                  title={f === "wrong_variant" ? r.variantLabel : undefined}
                >
                  {f === "wrong_variant" && r.variantLabel
                    ? "Другой вариант"
                    : reasons[f]}
                  {f === "wrong_variant" && r.skuId && " #" + r.skuId}
                </b>
              ))}
              {!r.skuId && <small>Артикул неизвестен</small>}
              <time>{date(r.createdAt)}</time>
            </div>
            {r.pros && (
              <p>
                <span className="plus">+ Плюсы　</span>
                {r.pros}
              </p>
            )}
            {r.cons && (
              <p>
                <span className="minusText">− Минусы　</span>
                {r.cons}
              </p>
            )}
            {r.text && <p>{r.text}</p>}
            {!r.text && !r.pros && !r.cons && <small>Без текста</small>}
            {r.photos.length > 0 && <PhotoGallery photos={r.photos} />}
          </article>
        ))}
        {results.length > limit && (
          <LiquidButton
            className="btn more"
            onClick={() => show((n) => n + 25)}
          >
            Показать ещё {Math.min(25, results.length - limit)}
          </LiquidButton>
        )}
      </m.div>
    </>
  );
}
