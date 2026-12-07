// Product photos by exact barcode (founder, 7/12). Pure helpers; the fetching lives in src/server/photos.ts.
// Source: Open Food Facts (open database, photos CC BY-SA). Only the small front photo (~200 px), only on an
// exact barcode match — never a guess by name.

/** The codes to try for one barcode: as written, and as EAN-13 (a 12-digit UPC with a leading 0). */
export function barcodeCandidates(barcode: string): string[] {
  const c = barcode.replace(/\D/g, "");
  if (!/^\d{8}$|^\d{12,14}$/.test(c)) return [];
  const out = [c];
  if (c.length === 12) out.push(`0${c}`);
  if (c.length === 14 && c.startsWith("0")) out.push(c.slice(1));
  return [...new Set(out)];
}

/** Barcodes a shop makes up for itself (in-store codes) are never in a public database: don't ask. */
export function isStoreCode(barcode: string): boolean {
  const c = barcode.replace(/\D/g, "");
  return /^0?1000000/.test(c) || /^2\d{11,12}$/.test(c);
}

export const offProductUrl = (code: string) =>
  `https://world.openfoodfacts.org/api/v2/product/${code}?fields=code,image_front_small_url,image_small_url`;

/** The small front photo URL from an Open Food Facts answer, if it's a real exact match. */
export function offPhotoUrl(code: string, answer: unknown): string | null {
  const a = answer as { status?: number; code?: string; product?: { image_front_small_url?: string; image_small_url?: string } } | null;
  if (!a || a.status !== 1 || !a.product) return null;
  const url = a.product.image_front_small_url || a.product.image_small_url;
  if (!url || !/^https:\/\/images\.openfoodfacts\.org\//.test(url)) return null;
  return url;
}
