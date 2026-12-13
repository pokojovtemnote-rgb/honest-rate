import { AnimatePresence, m } from "motion/react";
import { SPRING_SMOOTH } from "./motion";
import { LiquidButton } from "./LiquidButton";
import { useState, useRef, useEffect } from "react";
import type { Review } from "../types/review";
import { Icon } from "./Icon";
import {
  imageCandidates,
  rememberPhoto,
  wbImageUrl,
} from "../adapters/wbPhotos";
const nextPhoto = (index: number, delta: number, total: number) =>
  (index + delta + total) % total;
function Photo({
  urls,
  alt,
  onExhausted,
}: {
  urls: string[];
  alt: string;
  onExhausted?: () => void;
}) {
  const [attempt, retry] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const src = urls[attempt];
  if (!src) return onExhausted ? null : <span>Фото недоступно</span>;
  return (
    <img
      key={src}
      alt={alt}
      loading={attempt || !onExhausted ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy={wbImageUrl(src) ? "origin" : "no-referrer"}
      data-loaded={loaded}
      onLoad={() => {
        setLoaded(true);
        if (attempt > 0) rememberPhoto(src);
      }}
      onError={() => {
        setLoaded(false);
        if (attempt + 1 === urls.length) onExhausted?.();
        retry(attempt + 1);
      }}
      src={src}
    />
  );
}
export function PhotoGallery({ photos }: { photos: Review["photos"] }) {
  const [broken, setBroken] = useState<string[]>([]);
  const [index, select] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const available = photos
    .map((p) => {
      const urls = imageCandidates(p.thumb, p.full);
      return { p, urls, key: JSON.stringify(urls) };
    })
    .filter((item) => item.urls.length && !broken.includes(item.key));
  const visible = available.slice(0, 4);
  const [album, setAlbum] = useState(photos);
  const touch = useRef<number | null>(null);
  const current = index === null ? undefined : album[index];
  const large = current ? imageCandidates(current.full, current.thumb) : [];
  const [direction, setDirection] = useState<-1 | 1>(1);
  const [zoom, setZoom] = useState(false);
  const close = () => select(null);
  const move = (step: -1 | 1) => {
    if (album.length < 2) return;
    setZoom(false);
    setDirection(step);
    select((i) => (i === null ? null : nextPhoto(i, step, album.length)));
  };
  useEffect(() => {
    const box = dialog.current;
    if (!box || index === null) return;
    if (!current) {
      box.close();
      return;
    }
    if (!box.open) box.showModal();
  }, [index, current]);
  return (
    <div className="gallery">
      {visible.map(({ p, urls, key }, i) => (
        <button
          key={key}
          aria-label={"Открыть фото " + (photos.indexOf(p) + 1)}
          onClick={() => {
            setAlbum(available.map((item) => item.p));
            setZoom(false);
            select(i);
          }}
        >
          <Photo
            urls={urls}
            alt=""
            onExhausted={() => setBroken((old) => [...old, key])}
          />
          {i === 3 && available.length > 4 && (
            <span>+{available.length - 4}</span>
          )}
        </button>
      ))}
      <dialog
        ref={dialog}
        aria-label="Фотографии отзыва"
        onTouchCancel={() => {
          touch.current = null;
        }}
        onTouchStart={(e) => {
          touch.current = e.touches.length === 1 ? e.touches[0]!.clientX : null;
        }}
        onTouchEnd={(e) => {
          if (touch.current === null || !e.changedTouches[0]) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 50) move(dx < 0 ? 1 : -1);
        }}
        onClose={close}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            e.stopPropagation();
            move(e.key === "ArrowRight" ? 1 : -1);
          }
        }}
      >
        <AnimatePresence onExitComplete={() => dialog.current?.close()}>
          {current && index !== null && (
            <m.div
              className="viewer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) close();
              }}
            >
              <LiquidButton
                className="exitPhoto"
                aria-label="Закрыть фото"
                onClick={close}
              >
                <Icon name="close" />
              </LiquidButton>
              <m.div
                className="photoStage"
                initial={{ scale: 0.91 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.92 }}
                transition={SPRING_SMOOTH}
              >
                <m.div
                  key={index}
                  className="picture"
                  initial={{ x: direction * 38, opacity: 0 }}
                  animate={{ x: 0, opacity: 1, scale: zoom ? 2 : 1 }}
                  transition={SPRING_SMOOTH}
                  data-zoomed={zoom}
                  onDoubleClick={() => setZoom((value) => !value)}
                >
                  <Photo urls={large} alt={"Фото " + (index + 1)} />
                </m.div>
              </m.div>
              <div className="photoNav glass row">
                {album.length > 1 && (
                  <LiquidButton
                    className="prevPhoto"
                    aria-label="Предыдущее фото"
                    onClick={() => move(-1)}
                  >
                    <Icon name="arrow" />
                  </LiquidButton>
                )}
                <b aria-live="polite">
                  {index + 1} / {album.length}
                </b>
                {album.length > 1 && (
                  <LiquidButton
                    aria-label="Следующее фото"
                    onClick={() => move(1)}
                  >
                    <Icon name="arrow" />
                  </LiquidButton>
                )}
                <LiquidButton
                  aria-label={zoom ? "Уменьшить фото" : "Увеличить фото"}
                  aria-pressed={zoom}
                  onClick={() => setZoom((value) => !value)}
                >
                  <Icon name={zoom ? "zoomOut" : "zoomIn"} />
                </LiquidButton>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </dialog>
    </div>
  );
}
