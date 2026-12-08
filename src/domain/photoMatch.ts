// Photos by name (founder, 8/12): for products with no barcode, search Open Food Facts by name and suggest the
// best match — only when brand, name and size agree. A person says "right photo" before it's ever shown in the app.
// Pure helpers; the searching lives in src/server/photoSuggest.ts.

export interface OffHit {
  code: string;
  product_name?: string;
  brands?: string;
  quantity?: string;
  image_front_small_url?: string;
}

const STOP = new Set([
  "the", "and", "de", "del", "la", "le", "di", "of", "with", "in", "a", "en", "et",
  "case", "pack", "pk", "bottle", "bottles", "btl", "can", "cans", "glass", "pet", "each", "box", "x",
]);

/** Lower case, no accents, words only. */
export function words(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/(\d)\s*(ml|cl|l|oz|g|kg|lb)\b/g, " ")
    .replace(/[^a-z0-9& ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** A size in ml (liquids) or g (weights), from "750 ml", "75cl", "1.75L", "12 fl oz", "Case of 24 × 330 ml". */
export function sizeOf(s: string | undefined): { amount: number; kind: "ml" | "g" } | null {
  if (!s) return null;
  const t = s.toLowerCase().replace(",", ".");
  const m = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(ml|cl|l|ltr|litre|liter|fl\.? ?oz|oz|g|kg|lb)\b/g)].pop();
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2].replace(/\s|\./g, "");
  if (u === "ml") return { amount: n, kind: "ml" };
  if (u === "cl") return { amount: n * 10, kind: "ml" };
  if (["l", "ltr", "litre", "liter"].includes(u)) return { amount: n * 1000, kind: "ml" };
  if (u === "floz") return { amount: n * 29.57, kind: "ml" };
  if (u === "oz") return { amount: n * 28.35, kind: "g" }; // "oz" on its own: weight, unless the other side says ml
  if (u === "g") return { amount: n, kind: "g" };
  if (u === "kg") return { amount: n * 1000, kind: "g" };
  return { amount: n * 453.6, kind: "g" };
}

/** Same size, allowing rounding (70 cl ≈ 750 ml; 12 oz ≈ 355 ml). Unknown on either side: not a mismatch. */
export function sameSize(a: string | undefined, b: string | undefined): boolean | null {
  const x = sizeOf(a);
  const y = sizeOf(b);
  if (!x || !y) return null;
  // a bare "oz" may be fluid ounces on a drink: compare amounts only (1 oz ≈ 28.35 g ≈ 29.57 ml).
  // 70 cl (Europe) and 750 ml (US) bottles carry the same label, so they count as the same size.
  const ratio = x.amount / y.amount;
  return ratio > 0.9 && ratio < 1.12;
}

/** How well an Open Food Facts product matches ours: 0–1, or 0 when brand or size clearly disagree. */
export function matchScore(ours: { name: string; pack?: string }, hit: OffHit): number {
  // A photo address, when the search gives one, must be Open Food Facts' own (otherwise it's looked up by code).
  if (hit.image_front_small_url && !/^https:\/\/images\.openfoodfacts\.org\//.test(hit.image_front_small_url)) return 0;
  const mine = new Set(words(ours.name));
  if (!mine.size) return 0;
  const brandWords = words((hit.brands ?? "").split(",")[0] ?? "");
  const theirName = words(hit.product_name ?? "");
  const theirs = new Set([...brandWords, ...theirName]);
  if (!theirName.length) return 0;
  // the brand must be in our name
  if (brandWords.length && !brandWords.some((w) => mine.has(w))) return 0;
  // A variant word on theirs that ours doesn't have (Guinness 0.0 for Guinness, Diet Coke for Coke): another product.
  const VARIANT = /\b(0[.,]0|zero|alcohol[- ]free|non[- ]alcoholic|sans alcool|diet|light|lite|decaf|sugar[- ]free|low[- ]fat)\b/i;
  const theirRaw = hit.product_name ?? "";
  const v = theirRaw.match(VARIANT);
  if (v && !new RegExp(`\\b${v[1].replace(/[.,]/, "[.,]")}\\b`, "i").test(ours.name)) return 0;
  const size = sameSize(ours.pack ?? ours.name, hit.quantity);
  if (size === false) return 0;
  const coverage = [...mine].filter((w) => theirs.has(w)).length / mine.size;
  const precision = theirName.filter((w) => mine.has(w)).length / theirName.length;
  if (precision < 0.6) return 0; // their name says more than ours (e.g. "Vodka Citron" for plain vodka): another product
  const score = 0.6 * coverage + 0.4 * precision;
  return size === true ? score : score * 0.85; // size not known on one side: a little less sure
}

export const SUGGEST_AT = 0.62;

/** The best hit worth suggesting, if any. */
export function bestMatch(ours: { name: string; pack?: string }, hits: OffHit[]): { hit: OffHit; score: number } | null {
  let best: { hit: OffHit; score: number } | null = null;
  for (const hit of hits) {
    const score = matchScore(ours, hit);
    if (score >= SUGGEST_AT && (!best || score > best.score)) best = { hit, score };
  }
  return best;
}

/** What to type into the search: our name without sizes, vintages and pack words. */
export function searchTerms(name: string): string {
  return words(name.replace(/\b(19|20)\d{2}\b/g, " ")).slice(0, 6).join(" ");
}

/** Open Food Facts' search service (faster, meant for apps); the older search below is the fallback. */
export const offSearchServiceUrl = (terms: string) =>
  `https://search.openfoodfacts.org/search?q=${encodeURIComponent(terms)}&page_size=10&fields=code,product_name,brands,quantity`;

/** Hits from either search, in one shape (the search service may give brands as a list). */
export function toHits(body: unknown): OffHit[] {
  const b = body as { hits?: unknown[]; products?: unknown[] } | null;
  const raw = (b?.hits ?? b?.products ?? []) as Record<string, unknown>[];
  return raw
    .filter((h) => typeof h.code === "string" && h.code)
    .map((h) => ({
      code: String(h.code),
      product_name: typeof h.product_name === "string" ? h.product_name : undefined,
      brands: Array.isArray(h.brands) ? h.brands.join(", ") : typeof h.brands === "string" ? h.brands : undefined,
      quantity: typeof h.quantity === "string" ? h.quantity : undefined,
      image_front_small_url: typeof h.image_front_small_url === "string" ? h.image_front_small_url : undefined,
    }));
}

export const offSearchUrl = (terms: string) =>
  `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(terms)}&search_simple=1&action=process&json=1&page_size=10&fields=code,product_name,brands,quantity,image_front_small_url`;

/** Products worth a name search: branded packaged goods, not wine with a vintage, not K-Marks' cut-short names. */
export function worthSearching(p: { name: string; vendorId: string; category: string }): boolean {
  if (p.vendorId === "k-marks") return false;
  if (/\b(19|20)\d{2}\b/.test(p.name)) return false; // a vintage: Open Food Facts rarely has the right one
  if (!["beverage", "wine_spirits", "dry", "dairy", "frozen", "bakery"].includes(p.category)) return false;
  return words(p.name).length >= 2;
}
