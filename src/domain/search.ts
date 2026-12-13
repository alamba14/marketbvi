// Shop search that forgives typos and plurals and knows kitchen words ("fish" finds seafood).
import type { Product } from "./types";

const SYNONYMS: Record<string, string[]> = {
  fish: ["seafood"], veg: ["produce"], veggies: ["produce"], vegetables: ["produce"], fruit: ["produce"],
  booze: ["wine", "spirits"], drinks: ["beverage"], soda: ["beverage"], meat: ["meat"], cheese: ["dairy"],
  bread: ["bakery"], frozen: ["frozen"], liquor: ["spirits"],
};

const norm = (w: string) => w.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/(ies)$/, "y").replace(/(es|s)$/, "");

/** Edit distance with an early stop (only small distances matter here). */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** The searchable words of a product (name, category, vendor, SKU). Work it out once per catalog, not per keystroke. */
export function searchWords(p: Product, extra: string): string[] {
  return `${p.name} ${p.category.replace("_", " ")} ${extra} ${p.sku}`.split(/[^\p{L}\p{N}]+/u).map(norm).filter(Boolean);
}

/** The query, ready to test against many products. */
export function queryWords(q: string): string[] {
  return q.split(/\s+/).map(norm).filter(Boolean);
}

/** Every word of the query must match a word of the product (name, category, vendor, SKU): exact start, or a near miss. */
export function searchMatches(p: Product, extra: string, q: string): boolean {
  return wordsMatch(searchWords(p, extra), queryWords(q));
}

export function wordsMatch(hay: string[], words: string[]): boolean {
  if (!words.length) return true;
  return words.every((w) => {
    const alts = [w, ...(SYNONYMS[w] ?? [])];
    return alts.some((a) => hay.some((h) => h.startsWith(a) || (a.length >= 4 && within(a, h.slice(0, a.length + 1), a.length >= 7 ? 2 : 1))));
  });
}
