// Vendors keep their own products (founder, 8/12): one at a time on "Products", or many at once from a
// spreadsheet they download, change and upload. Pure: what the sheet says vs what's live → a plan to confirm.
import { parseCsv } from "./catalogImport";
import { fromShopify, isShopifyExport, SHOPIFY_COLUMNS } from "./shopifySheet";
import type { Category, Product } from "./types";

export const SHEET_COLUMNS = ["code", "product", "category", "pack", "unit", "price", "stock"] as const;

const CATEGORY_WORDS: Record<Category, string> = {
  produce: "Produce", meat: "Meat", seafood: "Seafood", dairy: "Dairy & eggs", dry: "Pantry", bakery: "Bakery",
  beverage: "Drinks", wine_spirits: "Wine & spirits", frozen: "Frozen", supplies: "Supplies",
};
const STOCK_WORDS = { in: "In stock", low: "Running low", out: "Out" } as const;

/** A price rise above this share gets a heads-up for the order desk (a typo, or worth telling the kitchens). */
export const BIG_RISE = 0.2;

export function categoryFrom(s: string | undefined): Category | null {
  const t = (s ?? "").trim().toLowerCase();
  if (!t) return null;
  for (const [k, v] of Object.entries(CATEGORY_WORDS) as [Category, string][]) if (t === k || t === v.toLowerCase()) return k;
  if (/wine|spirit|liquor|beer & wine/.test(t)) return "wine_spirits";
  if (/drink|beverage|water|soda|juice|beer/.test(t)) return "beverage";
  if (/dairy|egg|cheese/.test(t)) return "dairy";
  if (/pantry|dry|grocery/.test(t)) return "dry";
  if (/fish|seafood/.test(t)) return "seafood";
  if (/meat|poultry/.test(t)) return "meat";
  if (/fruit|veg|produce/.test(t)) return "produce";
  if (/bread|bakery|pastry/.test(t)) return "bakery";
  if (/frozen/.test(t)) return "frozen";
  if (/suppl|paper|clean|dispos/.test(t)) return "supplies";
  return null;
}

export function stockFrom(s: string | undefined): Product["availability"] | null {
  const t = (s ?? "").trim().toLowerCase();
  if (!t || /^(in|in stock|yes|y|available|ok)$/.test(t)) return "in";
  if (/^(low|running low|few|limited)$/.test(t)) return "low";
  if (/^(out|out of stock|no|n|0|none|sold out)$/.test(t)) return "out";
  return null;
}

export function priceFrom(s: string | undefined): number | null {
  const raw = (s ?? "").trim();
  // "58,50" is a comma decimal (European style): refuse it rather than read $5,850.
  if (/^\$?\s*\d+,\d{1,2}$/.test(raw)) return null;
  const t = raw.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Math.round(Number(t) * 100) / 100;
  return n > 0 && n < 100_000 ? n : null;
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The vendor's live products as a spreadsheet (CSV) to change and upload again. */
export function toSheet(products: Product[]): string {
  const rows = [...products]
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
    .map((p) => [p.sku, p.name, CATEGORY_WORDS[p.category], p.pack, p.unit, p.price.toFixed(2), STOCK_WORDS[p.availability]].map(csvCell).join(","));
  return "﻿" + [SHEET_COLUMNS.join(","), ...rows].join("\n") + "\n";
}

export const slug = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60);

/** Fields a vendor can change on one product. */
export type ProductFields = Pick<Product, "name" | "category" | "pack" | "unit" | "price" | "availability">;
export type Change = { id: string; before: ProductFields; after: ProductFields; bigRise: boolean };

export interface SheetPlan {
  add: Product[];
  change: Change[];
  /** Live products not on the sheet: removed only if the vendor says so. */
  missing: Product[];
  problems: { row: number; text: string }[];
  unchanged: number;
  /** A Shopify export: products that are draft or archived there (left out). */
  notActive?: number;
  shopify?: boolean;
}

/** Letters and digits only, for matching "Taralli - 500g" with "Taralli" + "500 g". */
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

const fields = (p: Product): ProductFields => ({ name: p.name, category: p.category, pack: p.pack, unit: p.unit, price: p.price, availability: p.availability });
const same = (a: ProductFields, b: ProductFields) => (Object.keys(a) as (keyof ProductFields)[]).every((k) => a[k] === b[k]);
export const isBigRise = (before: number, after: number) => after > before * (1 + BIG_RISE) + 0.004;

/** A unit for a new product when the sheet leaves it blank. */
function unitFor(pack: string, category: Category): string {
  if (/\bper\s*lb\b|\/\s*lb\b/i.test(pack)) return "lb";
  if (/\bper\s*kg\b/i.test(pack)) return "kg";
  if (/^case\b/i.test(pack)) return "case";
  return category === "wine_spirits" ? "bottle" : "each";
}

export function newProduct(vendor: { id: string; short: string }, sku: string, f: ProductFields): Product {
  const catchWeight = f.unit === "lb" || f.unit === "kg";
  const heavy = (f.unit === "case" && (f.category === "beverage" || f.category === "wine_spirits")) || /\b([2-9]\d|\d{3})\s*lb\b/i.test(f.pack);
  return { id: `${vendor.short.toLowerCase()}-${slug(sku)}`, vendorId: vendor.id, sku, ...f, catchWeight, heavy };
}

/** Check one product's fields (the single-product editor and each sheet row). */
export function checkFields(f: Partial<ProductFields>): string | null {
  if (f.name !== undefined && !f.name.trim()) return "Give the product a name";
  if (f.name !== undefined && f.name.length > 120) return "The name is too long (120 letters at most)";
  if (f.price !== undefined && !(f.price > 0 && f.price < 100_000)) return "Give a price above $0";
  if (f.pack !== undefined && f.pack.length > 80) return "The pack is too long (80 letters at most)";
  if (f.unit !== undefined && !/^[a-z][a-z ]{0,19}$/i.test(f.unit.trim())) return "Give a unit, e.g. case, bottle, lb, each";
  return null;
}

/** Compare the uploaded sheet with the vendor's live products. Nothing is guessed: rows with a problem are listed and left alone. */
export function planSheet(csv: string, live: Product[], vendor: { id: string; short: string }): SheetPlan {
  const parsed = parseCsv(csv) as unknown as Record<string, string>[];
  if (!parsed.length) return { add: [], change: [], missing: [], problems: [], unchanged: 0 };
  const cols = Object.keys(parsed[0]).map((c) => c.trim().toLowerCase());
  const shopify = isShopifyExport(cols);
  if (!shopify && (!cols.includes("product") || !cols.includes("price")))
    throw new Error("This isn't your products sheet. Upload your list from the app (Download your list) or your Shopify product export, as it is.");
  if (shopify) {
    const conv = fromShopify(parsed);
    return planRows(conv.rows, live, vendor, { shopify: true, notActive: conv.notActive });
  }
  return planRows(parsed.map((raw, i) => ({ row: i + 2, r: raw })), live, vendor); // the spreadsheet's row number (row 1 is the headings)
}

/** Rows in the sheet's shape (code, product, category, pack, price, stock) → the plan. Shared by the upload and the
 *  automatic sync, so both match products the same way. `shopify`: rows came from Shopify (types stay MarketBVI's). */
export function planRows(
  rows: { row: number; r: Record<string, string> }[],
  live: Product[],
  vendor: { id: string; short: string },
  opts: { shopify?: boolean; notActive?: number } = {},
): SheetPlan {
  const shopify = !!opts.shopify;
  const plan: SheetPlan = { add: [], change: [], missing: [], problems: [], unchanged: 0, ...(shopify ? { shopify: true, notActive: opts.notActive ?? 0 } : {}) };
  const bySku = new Map(live.map((p) => [p.sku.toLowerCase(), p]));
  const byName = new Map(live.map((p) => [`${p.name}|${p.pack}`.toLowerCase(), p]));
  // Looser matches, so the same product written a little differently isn't added twice.
  const byNorm = new Map(live.map((p) => [norm(p.name) + "|" + norm(p.pack), p]));
  const byFull = new Map(live.map((p) => [norm(p.name + p.pack), p]));
  const nameCount = new Map<string, number>();
  for (const p of live) nameCount.set(norm(p.name), (nameCount.get(norm(p.name)) ?? 0) + 1);
  const byOnlyName = new Map(live.filter((p) => nameCount.get(norm(p.name)) === 1).map((p) => [norm(p.name), p]));
  const seen = new Set<string>();
  const onSheet = new Set<string>();
  rows.forEach(({ row, r: raw }) => {
    const r: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) r[k.trim().toLowerCase()] = (v ?? "").trim();
    if (Object.values(r).every((v) => !v)) return; // empty line
    const code = r.code ?? "";
    const name = r.product ?? "";
    const pk = r.pack ?? "";
    const existing =
      (code ? bySku.get(code.toLowerCase()) : undefined) ??
      (code && !shopify ? undefined : byName.get(`${name}|${pk}`.toLowerCase()) ??
        byNorm.get(norm(name) + "|" + norm(pk)) ??
        byFull.get(norm(name + pk)) ??
        (pk ? undefined : byOnlyName.get(norm(name))));
    const label = r.product || code || `row ${row}`;
    if (existing) onSheet.add(existing.id); // on the sheet, even with a problem: never removed for it
    const price = priceFrom(r.price);
    if (price === null)
      return void plan.problems.push({
        row,
        text: /^\$?\s*\d+,\d{1,2}$/.test((r.price ?? "").trim())
          ? `${label}: write the price with a dot, e.g. 58.50`
          : /^\$?\s*0*(\.0*)?$/.test((r.price ?? "").trim())
            ? `${label}: no price ($0)${shopify ? " in Shopify" : ""}. Add the price and it comes in with the next update`
            : `${label}: no price, or not a number`,
      });
    // A blank stock cell keeps the product's stock as it is (in stock for a new product).
    const stock = r.stock?.trim() ? stockFrom(r.stock) : existing?.availability ?? "in";
    if (stock === null) return void plan.problems.push({ row, text: `${label}: stock should be In stock, Running low or Out` });
    // From Shopify, a product already here keeps the type MarketBVI gave it (Shopify's categories are for shoppers).
    const category = shopify && existing ? existing.category : categoryFrom(r.category) ?? existing?.category ?? (r.category ? null : "dry");
    if (!category) return void plan.problems.push({ row, text: `${label}: unknown category “${r.category}”` });
    // A blank cell keeps what's there now.
    // The same name or pack written a little differently ("500g" for "500 g") keeps what's here.
    const pack = existing && (!r.pack?.trim() || norm(r.pack) === norm(existing.pack)) ? existing.pack : r.pack?.trim() || existing?.pack || "";
    const f: ProductFields = {
      name:
        existing && (!r.product || norm(r.product) === norm(existing.name) || norm(r.product) === norm(existing.name + existing.pack))
          ? existing.name
          : r.product || existing?.name || "",
      category,
      pack: pack || "Each",
      unit: (r.unit?.trim() || existing?.unit || unitFor(pack, category)).toLowerCase(),
      price,
      availability: stock,
    };
    const bad = checkFields(f);
    if (bad) return void plan.problems.push({ row, text: `${label}: ${bad.toLowerCase()}` });
    const key = (existing?.sku ?? code ?? slug(`${f.name} ${f.pack}`)).toLowerCase() || slug(`${f.name} ${f.pack}`);
    if (seen.has(key)) return void plan.problems.push({ row, text: `${label}: listed twice (code ${code || "—"}); kept the first` });
    seen.add(key);
    if (existing) {
      const before = fields(existing);
      if (same(before, f)) plan.unchanged++;
      else plan.change.push({ id: existing.id, before, after: f, bigRise: isBigRise(before.price, f.price) });
    } else {
      plan.add.push(newProduct(vendor, code || slug(`${f.name} ${f.pack}`), f));
    }
  });
  for (const p of live) if (!onSheet.has(p.id)) plan.missing.push(p);
  return plan;
}

/** A spreadsheet's rows (first row = headings) → the CSV the upload sends. A Shopify export keeps only the columns
 * we read, so a big export (descriptions, pictures, SEO) stays small. */
export function uploadCsv(table: string[][]): string {
  const rows = table.filter((r) => r.some((c) => (c ?? "").trim()));
  if (!rows.length) return "";
  const head = rows[0].map((h) => (h ?? "").trim().toLowerCase());
  const keep = isShopifyExport(head)
    ? head.map((h, i) => ((SHOPIFY_COLUMNS as readonly string[]).includes(h) ? i : -1)).filter((i) => i >= 0)
    : head.map((_, i) => i);
  return [head, ...rows.slice(1)].map((r) => keep.map((i) => csvCell(r[i] ?? "")).join(",")).join("\n") + "\n";
}

/** What the vendor sees before saving (upload preview and the sync's first check): counts and short samples. */
export function planSummary(plan: SheetPlan) {
  const stock = { in: "In stock", low: "Running low", out: "Out" } as const;
  const other = (c: Change) => c.before.availability !== c.after.availability || c.before.pack !== c.after.pack || c.before.name !== c.after.name || c.before.unit !== c.after.unit || c.before.category !== c.after.category;
  return {
    add: plan.add.length, change: plan.change.length, unchanged: plan.unchanged, missing: plan.missing.length,
    addSample: plan.add.slice(0, 8).map((p) => `${p.name}, ${p.pack} — $${p.price.toFixed(2)}`),
    priceSample: plan.change.filter((c) => c.before.price !== c.after.price).slice(0, 8).map((c) => ({
      name: c.after.name, before: c.before.price, after: c.after.price, bigRise: c.bigRise,
      // A big drop is as worth checking as a big rise (a shop's walk-in price, a typo): founder 20/12, Mangia.
      bigDrop: c.before.price > 0 && c.after.price < c.before.price * 0.8,
    })),
    bigRises: plan.change.filter((c) => c.bigRise).length,
    // Every price that moved more than 20% either way: the only thing worth the vendor's eye before saving.
    checkSample: plan.change
      .filter((c) => c.before.price > 0 && (c.after.price > c.before.price * 1.2 || c.after.price < c.before.price * 0.8))
      .slice(0, 6)
      .map((c) => ({ name: c.after.name, before: c.before.price, after: c.after.price })),
    checkCount: plan.change.filter((c) => c.before.price > 0 && (c.after.price > c.before.price * 1.2 || c.after.price < c.before.price * 0.8)).length,
    // Everything else that changes (stock, pack, name, unit, type), so nothing flips unseen.
    otherSample: plan.change
      .filter(other)
      .map((c) => {
        const what: string[] = [];
        if (c.before.availability !== c.after.availability) what.push(`${stock[c.before.availability]} → ${stock[c.after.availability]}`);
        if (c.before.pack !== c.after.pack) what.push(`pack ${c.before.pack || "—"} → ${c.after.pack}`);
        if (c.before.name !== c.after.name) what.push(`name was “${c.before.name}”`);
        if (c.before.unit !== c.after.unit) what.push(`sold by ${c.before.unit} → ${c.after.unit}`);
        if (c.before.category !== c.after.category) what.push("type changed");
        return `${c.after.name}: ${what.join(", ")}`;
      })
      .slice(0, 10),
    otherCount: plan.change.filter(other).length,
    missingSample: plan.missing.slice(0, 8).map((p) => p.name),
    problems: plan.problems.slice(0, 30),
    problemCount: plan.problems.length,
    shopify: !!plan.shopify,
    notActive: plan.notActive ?? 0,
  };
}
export type PlanSummary = ReturnType<typeof planSummary>;
