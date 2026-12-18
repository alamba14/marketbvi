// A vendor on Shopify uploads Shopify's own product export as it is (Products → Export; CSV, or opened and saved in
// Excel). Pure: Shopify's rows → the products sheet's rows (code, product, category, pack, price, stock).
// The code is Shopify's Handle: one per product, stable between exports. (Variant SKU is free text in Shopify;
// Mangia uses it for shelf letters, so it can't identify a product.)
import type { Category } from "./types";

type Row = Record<string, string>;

/** The Shopify columns we read. Everything else (descriptions, images, SEO …) is dropped before upload. */
export const SHOPIFY_COLUMNS = [
  "handle", "title", "option1 name", "option1 value", "option2 name", "option2 value", "option3 name", "option3 value",
  "variant price", "product category", "type", "variant inventory tracker", "variant inventory qty",
  "variant inventory policy", "status", "gift card",
] as const;

export function isShopifyExport(columns: string[]): boolean {
  const c = new Set(columns.map((x) => x.trim().toLowerCase()));
  return c.has("handle") && c.has("title") && c.has("variant price");
}

/** Shopify's category path ("Food, Beverages & Tobacco > Food Items > Dairy Products > Cheese") → our type. */
export function shopifyCategory(path: string, title = ""): Category | null {
  const segs = path.split(">").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const t = title.toLowerCase();
  const wineWords = /\b(wine|vino|prosecco|spumante|champagne|chardonnay|pinot|merlot|cabernet|chianti|amarone|rosé|rose wine|vodka|rum|gin|whisk(e)?y|tequila|liqueur|limoncello|beer)\b/;
  if (!segs.length || segs[0].startsWith("uncategori")) return wineWords.test(t) ? "wine_spirits" : null;
  const p = segs.join(" > ");
  if (/alcoholic/.test(p)) return "wine_spirits";
  if (segs[1] === "beverages") return "beverage";
  if (/frozen/.test(p) && !/fresh & frozen/.test(p)) return "frozen";
  if (segs[0].startsWith("food")) {
    const deep = segs.slice(3).join(" > "); // past "food … > food items > <group>"
    const group = segs[2] ?? "";
    if (/meat, seafood/.test(group)) return /seafood|fish/.test(deep) ? "seafood" : /egg/.test(deep) ? "dairy" : "meat";
    if (/seafood|fish/.test(group)) return "seafood";
    if (/meat/.test(group)) return "meat";
    if (/dairy/.test(group)) return "dairy";
    if (/bakery|bread/.test(group)) return "bakery";
    if (/fruits & vegetables/.test(group)) return /fresh/.test(deep) ? "produce" : "dry"; // canned and jarred: pantry
    return "dry";
  }
  // Home & Garden, Business & Industrial (food service), Health & Beauty, …: supplies.
  return "supplies";
}

const SIZE = /\s*-?\s*(\(?\d+(?:[.,]\d+)?\s*(?:x\s*\d+(?:[.,]\d+)?\s*)?(?:g|gr|grams?|kg|ml|cl|l|lt|ltr|litres?|liters?|oz|fl\.?\s?oz|lb|lbs)\b\.?\)?)$/i;

/** "Taralli Italian Crackers - 500g" → name "Taralli Italian Crackers", pack "500g". No size found: pack empty. */
export function splitTitle(title: string): { name: string; pack: string } {
  const s = title.trim().replace(/\s+/g, " ");
  const dash = s.match(/^(.*\S)\s*-\s+(.*\d.*)$/) ?? s.match(/^(.*\S)\s+-\s*(.*\d.*)$/);
  if (dash && dash[1].length >= 2) return { name: dash[1].trim(), pack: dash[2].trim() };
  const m = s.match(SIZE);
  if (m && m.index && m.index >= 2) return { name: s.slice(0, m.index).trim(), pack: m[1].replace(/^\(|\)$/g, "").trim() };
  return { name: s, pack: "" };
}

export interface ShopifyConversion {
  /** Our sheet's rows, each with the spreadsheet row it came from (for problem messages). */
  rows: { row: number; r: Row }[];
  /** Draft or archived in Shopify, or a gift card: left out. */
  notActive: number;
}

/** Shopify's rows → ours. Extra-image rows (only a handle and a picture) are skipped; variant rows take the product's title. */
export function fromShopify(rows: Row[]): ShopifyConversion {
  const out: ShopifyConversion = { rows: [], notActive: 0 };
  const titles = new Map<string, Row>(); // handle → its first row (title, category, status)
  rows.forEach((raw, i) => {
    const r: Row = {};
    for (const [k, v] of Object.entries(raw)) r[k.trim().toLowerCase()] = (v ?? "").toString().trim();
    const handle = r.handle ?? "";
    if (!handle) return;
    if (r.title) titles.set(handle, r);
    const first = titles.get(handle) ?? r;
    const options = [1, 2, 3].map((n) => r[`option${n} value`]).filter((v) => v && v !== "Default Title");
    if (!r.title && !r["variant price"] && !options.length) return; // an extra picture of the product
    const status = (first.status ?? "").toLowerCase();
    if ((status && status !== "active") || /^true$/i.test(first["gift card"] ?? "")) return void out.notActive++;
    const { name, pack } = splitTitle(first.title || handle);
    const qty = Number(r["variant inventory qty"]);
    const tracked = !!r["variant inventory tracker"] && (r["variant inventory policy"] ?? "deny").toLowerCase() === "deny";
    const category = shopifyCategory(first["product category"] ?? "", first.title ?? "");
    out.rows.push({
      row: i + 2,
      r: {
        code: options.length ? `${handle}/${options.join("/")}` : handle,
        product: name,
        category: category ?? "",
        pack: [pack, ...options].filter(Boolean).join(" · "),
        price: r["variant price"] ?? "",
        stock: tracked && Number.isFinite(qty) && qty <= 0 ? "Out" : "In stock",
      },
    });
  });
  return out;
}
