import type { Review } from "../types/review";
export function fullText(r: Review) {
  return [r.text, r.pros, r.cons]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
export function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function shingles(text: string) {
  const words = normalize(text).split(" ");
  const short = words.length < 4;
  const parts = short ? Array.from(words.join(" ")) : words;
  const n = short ? 4 : 3;
  const set = new Set<string>();
  for (let i = 0; i <= parts.length - n; i++)
    set.add(parts.slice(i, i + n).join(short ? "" : " "));
  return set;
}
export function jaccard(a: Set<string>, b: Set<string>) {
  let common = 0;
  for (const x of a) if (b.has(x)) common++;
  return common / (a.size + b.size - common || 1);
}
// Compare only candidates sharing at least one shingle.
export function duplicates(texts: Map<number, string>) {
  const index = new Map<string, number[]>(),
    sets = new Map<number, Set<string>>(),
    found = new Set<number>();
  for (const [id, text] of texts) {
    const set = shingles(text);
    const candidates = new Set<number>();
    for (const key of set) {
      const ids = index.get(key) ?? [];
      for (const other of ids) candidates.add(other);
      ids.push(id);
      index.set(key, ids);
    }
    for (const other of candidates) {
      if (found.has(other) && found.has(id)) continue;
      const prev = sets.get(other)!;
      if (
        Math.min(prev.size, set.size) >= 0.65 * Math.max(prev.size, set.size) &&
        jaccard(set, prev) >= 0.65
      ) {
        found.add(id);
        found.add(other);
      }
    }
    sets.set(id, set);
  }
  return found;
}
