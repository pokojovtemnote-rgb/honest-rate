import type { Review } from "../types/review";
import { obj, str } from "../core/json";
function url(...values: unknown[]) {
  for (const v of values) {
    const s = str(v);
    if (!/^(?:https?:)?\/\//i.test(s)) continue;
    try {
      const u = new URL(s, "https://localhost");
      if (
        !u.username &&
        !u.password &&
        !/\.(mp4|webm|mov|svg)$/i.test(u.pathname)
      )
        return u.href;
    } catch {
      continue;
    }
  }
  return "";
}
export function photoLinks(...sources: unknown[]): Review["photos"] {
  const photos: Review["photos"] = [];
  const seen = new Map<string, Review["photos"][number]>();
  for (const source of sources)
    for (const value of Array.isArray(source) ? source : [source]) {
      const x = obj(value);
      if (/video|avatar|icon/i.test(str(x.type, x.mediaType))) continue;
      const full = url(
        x.full,
        x.fullSize,
        x.originalUrl,
        x.url,
        x.src,
        x.link,
        value,
      );
      const thumb = url(x.thumb, x.miniSize, x.previewUrl, x.preview, full);
      if (!thumb) continue;
      const previous = seen.get(full || thumb);
      if (previous) {
        if (previous.thumb === previous.full) previous.thumb = thumb;
        continue;
      }
      const photo = { thumb, full: full || thumb };
      seen.set(photo.full, photo);
      photos.push(photo);
    }
  return photos;
}
export function domPhotos(el: Element) {
  const images = el.querySelectorAll<HTMLImageElement>(
    '.feedback__photo img,.feedback__photos img,img.feedback__photo,img[itemprop="image"],[data-review-photo] img,img[data-review-photo],[class*="photo" i] img,[class*="media" i] img,img[src*="multimedia"],img[src*="feedback"]',
  );
  const links = [];
  for (const img of images) {
    const thumb = img.dataset.src || img.currentSrc || img.src;
    if (
      img.closest('[class*="avatar" i],[class*="icon" i],[data-avatar]') ||
      /avatar|\/icons?\/|аватар/i.test(thumb + " " + img.alt)
    )
      continue;
    if (
      [img.width, img.height, img.naturalWidth, img.naturalHeight].some(
        (n) => n > 0 && n < 40,
      )
    )
      continue;
    const href = img.closest("a")?.href;
    links.push({
      thumb,
      full:
        img.dataset.full ||
        img.dataset.original ||
        (href && /\.(png|jpe?g|webp)(\?|$)/i.test(href) ? href : thumb),
    });
  }
  return photoLinks(links);
}
