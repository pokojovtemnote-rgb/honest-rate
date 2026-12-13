import { obj, str } from "../core/json";
import { photoLinks } from "./photos";
import type { Review } from "../types/review";
type Photo = Review["photos"][number];
const observed = new Map<string, Partial<Photo>>();
const hints = new Map<string, string>();
const volumes = new Map<number, string>();
const path =
  /^\/vol(\d+)\/part\d+\/(\d+)\/photos\/(ms|fs|big|small)\.(?:webp|jpg|jpeg)$/i;
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{11,12}$/i;
const geoHost =
  /^(?:[a-z0-9]+-)?feedback-uuid-(\d+)(?:-cdn-\d+)?\.(?:geobasket|wbbasket)\.ru$/i;
function geoDomain(shard: string) {
  const n = shard.padStart(2, "0");
  return "mow-feedback-uuid-" + n + "-cdn-" + n + ".geobasket.ru";
}
export function wbKeyPhoto(key: unknown) {
  if (typeof key !== "string") return;
  const match = /^([1-6])\/([^/]+)$/.exec(key);
  if (!match || !uuid.test(match[2]!)) return;
  const base = "https://" + geoDomain(match[1]!) + "/" + match[2] + "/";
  return { thumb: base + "ms.webp", full: base + "fs.webp" };
}
const geoPath = /^\/([^/]+)\/(ms|fs|big|small)\.(?:webp|jpg|jpeg)$/i;
// A first attempt for bare UUIDs only. An exact page URL always takes priority.
const defaultGeoHost = geoDomain("6");
function identify(value: string) {
  if (!/feedback/i.test(value)) return;

  try {
    const u = new URL(value, "https://www.wildberries.ru");
    if (u.protocol !== "https:" || u.username || u.password || u.port) return;
    if (geoHost.test(u.hostname)) {
      const match = geoPath.exec(u.pathname);
      if (match && uuid.test(match[1]!))
        return {
          u,
          id: match[1]!.toLowerCase(),
          size: match[2]!,
          vol: undefined,
        };
      return;
    }
    const match = path.exec(u.pathname);
    if (
      match &&
      /^feedback-?\d+\.(?:wbbasket\.ru|wbstatic\.net|wb\.ru)$/.test(u.hostname)
    )
      return { u, id: match[2]!, size: match[3]!, vol: Number(match[1]) };
  } catch {
    return;
  }
}
export function wbImageUrl(value: string) {
  return identify(value)?.u;
}
export function rememberPhoto(value: string, confirmed = true) {
  const meta = identify(value);
  if (!meta) return;
  const { u, vol, id, size } = meta;
  if (!confirmed) {
    if (observed.has(id) || hints.has(id)) return;
    hints.set(id, u.href);
    if (hints.size > 3000) hints.delete(hints.keys().next().value!);
    return id;
  }
  const key = /^(ms|small)$/i.test(size) ? "thumb" : "full";
  const pair = observed.get(id) ?? {};
  if (
    pair[key] === u.href &&
    (vol === undefined || volumes.get(vol) === u.host)
  )
    return;
  pair[key] = u.href;
  observed.set(id, pair);
  hints.delete(id);
  if (vol !== undefined) volumes.set(vol, u.host);
  if (observed.size > 3000) observed.delete(observed.keys().next().value!);
  if (volumes.size > 3000) volumes.delete(volumes.keys().next().value!);
  return id;
}
// The volume interval is inferred from public CDN examples. An exact observed URL wins.
function host(vol: number) {
  return (
    volumes.get(vol) ??
    "feedback" +
      String(Math.floor(vol / 384) + 1).padStart(2, "0") +
      ".wbbasket.ru"
  );
}
function sized(src: string, size: "ms" | "fs") {
  return src.replace(
    /\/(?:ms|fs)\.(webp|jpg|jpeg)(?=\?|$)/i,
    "/" + size + ".$1",
  );
}
export function numericPhoto(id: string) {
  if (!/^[1-9]\d{0,12}$/.test(id)) return;
  const vol = Math.floor(Number(id) / 100000),
    part = Math.floor(Number(id) / 1000);
  const pair = observed.get(id);
  const source =
    pair?.thumb ??
    pair?.full ??
    "https://" +
      host(vol) +
      "/vol" +
      vol +
      "/part" +
      part +
      "/" +
      id +
      "/photos/fs.webp";
  return {
    thumb: pair?.thumb ?? sized(source, "ms"),
    full: pair?.full ?? sized(source, "fs"),
  };
}
function absolute(value: unknown, peer?: URL) {
  const s = str(value);
  const domain = s.replace(/^(?:(?:https?:)?\/\/|\/)/i, "").split("/")[0]!;
  if (geoHost.test(domain)) return "https://" + s.slice(s.indexOf(domain));
  const relative = geoPath.exec("/" + s.replace(/^\//, "").split(/[?#]/)[0]);
  if (relative && uuid.test(relative[1]!)) {
    const id = relative[1]!.toLowerCase();
    const known = observed.get(id);
    const origin =
      peer && geoHost.test(peer.hostname)
        ? peer.origin
        : new URL(
            known?.full ??
              known?.thumb ??
              hints.get(id) ??
              "https://" + defaultGeoHost,
          ).origin;
    return origin + "/" + s.replace(/^\//, "");
  }
  const m = s.match(/^\/?vol(\d+)\/part\d+\//);
  if (m)
    return (
      "https://" +
      (peer?.host ?? host(Number(m[1]))) +
      "/" +
      s.replace(/^\//, "")
    );
  return s.replace(
    /^(?:(?:https?:)?\/\/|\/?)(feedback-?\d+\.(?:wbbasket\.ru|wbstatic\.net|wb\.ru)\/)/i,
    "https://$1",
  );
}
export function wbPhotoId(value: string) {
  return identify(value)?.id;
}
function parse(value: unknown) {
  const x = obj(value);
  const full = str(x.fullSize, x.full, x.originalUrl, x.url, x.src, value);
  const thumb = str(x.miniSize, x.thumb, x.previewUrl, x.preview);
  const f = absolute(full, wbImageUrl(absolute(thumb)));
  const t = absolute(thumb, wbImageUrl(f));
  const ready = photoLinks({ full: f, thumb: t })[0];
  if (!ready) {
    const id = str(x.photoUuid, x.uuid, x.photoId, x.id, value).toLowerCase();
    if (!uuid.test(id)) return numericPhoto(id);
    const pair = observed.get(id);
    const source =
      pair?.full ?? pair?.thumb ?? hints.get(id) ?? absolute(id + "/fs.webp");
    return {
      thumb: pair?.thumb ?? sized(source, "ms"),
      full: pair?.full ?? sized(source, "fs"),
    };
  }
  if (!thumb && wbImageUrl(f)) ready.thumb = sized(f, "ms");
  if (!full && wbImageUrl(t)) ready.full = sized(t, "fs");
  if (typeof value === "string" && wbImageUrl(f)) ready.full = sized(f, "fs");
  return ready;
}
export function wbPhotos(raw: Record<string, unknown>): Review["photos"] {
  const extract = (...sources: unknown[]) =>
    photoLinks(sources.flat().map(parse));
  const links = extract(raw.photoLinks);
  return links.length
    ? links
    : extract(
        raw.photos,
        raw.photo,
        raw.photoIds,
        raw.photoUuids,
        raw.photoUuid,
        raw.photosFullSize,
      );
}
export function imageCandidates(primary: string, secondary: string) {
  const meta = identify(primary);
  if (!meta) return [...new Set([primary, secondary].filter(Boolean))];
  const { u, vol, id, size } = meta;
  const mini = /^(ms|small)$/i.test(size);
  const pair = observed.get(id);
  const exact = mini ? pair?.thumb : pair?.full;
  const other = mini ? pair?.full : pair?.thumb;
  const urls = [
    exact,
    other && sized(other, mini ? "ms" : "fs"),
    other,
    primary,
    secondary,
    hints.get(id),
    sized(primary, mini ? "fs" : "ms"),
  ];
  if (vol !== undefined) {
    const guess = Math.floor(vol / 384) + 1;
    const neighbors =
      vol % 384 < 192 ? [guess - 1, guess + 1] : [guess + 1, guess - 1];
    const onHost = (domain: string) => "https://" + domain + u.pathname;
    urls.push(
      onHost(host(vol)),
      onHost("feedback" + String(guess).padStart(2, "0") + ".wbbasket.ru"),
      ...neighbors
        .filter((n) => n > 0)
        .map((n) =>
          onHost("feedback" + String(n).padStart(2, "0") + ".wbbasket.ru"),
        ),
      onHost(
        "feedback" + String(guess).padStart(2, "0") + ".wbstatic.net",
      ).replace(/\.webp(?=\?|$)/i, ".jpg"),
    );
  } else {
    const shard = geoHost.exec(u.hostname)![1]!.padStart(2, "0");
    const fallback =
      "https://feedback-uuid-" + shard + ".wbbasket.ru" + u.pathname;
    urls.push(
      "https://" + geoDomain(shard) + u.pathname,
      fallback,
      sized(fallback, mini ? "fs" : "ms"),
    );
  }
  return [...new Set(urls.filter((v): v is string => !!v))];
}
