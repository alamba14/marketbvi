// Vendor catalog import: turns the MarketBVI vendor product list (MarketBVI_products_import.csv,
// columns: id, vendor, vendor_type, category, sku, product, size, pack_qty, unit_price, case_price,
// price_type, source, captured, notes) into app products. Pure — no I/O. The script
// scripts/import-catalog.mts reads the file and writes the SQL; nothing is deleted, rows the
// file can't price are reported instead of guessed.
import type { Category, DropPoint, Product, Vendor, Weekday } from "./types";

export interface CatalogRow {
  id?: string;
  vendor: string;
  vendor_type?: string;
  category?: string;
  sku?: string;
  product: string;
  size?: string;
  pack_qty?: string;
  unit_price?: string;
  case_price?: string;
  price_type?: string;
  source?: string;
  captured?: string;
  notes?: string;
  /** Retail barcode (EAN/UPC), used to find the product's photo. */
  barcode?: string;
}

/** Vendors we know (contacts from the vendor catalog work). Drop points, days and minimums for the
 *  ones not yet in the app are placeholders until the setup visit (`toConfirm`). */
export const KNOWN_VENDORS: (Omit<Vendor, "bankName" | "accountMasked"> & { aliases: string[]; toConfirm?: boolean })[] = [
  { id: "riteway", name: "RiteWay", short: "RW", aliases: ["riteway", "rite way", "rtw"], dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 340 9000" },
  { id: "gourmet-foods", name: "Gourmet Foods", short: "GF", aliases: ["gourmet foods bvi", "gourmet foods"], dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 494 9567" },
  { id: "caribbean-cellars", name: "Caribbean Cellars", short: "CC", aliases: ["caribbean cellars"], dropPoints: ["trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 150, phone: "+1 284 393 4470" },
  { id: "tico", name: "TICO", short: "TI", aliases: ["tico"], dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5], minimumOrder: 150, phone: "+1 284 494 2211" },
  { id: "french-deli", name: "The French Deli", short: "FD", aliases: ["the french deli", "french deli"], dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 346 2195" },
  { id: "steakation", name: "Steakation", short: "ST", aliases: ["steakation"], dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [2, 4, 6], minimumOrder: 100, phone: "+1 284 394 1130" },
  { id: "supa-valu", name: "Supa Valu", short: "SV", aliases: ["supa valu", "supavalu"], dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 494 3600", toConfirm: true },
  { id: "onemart", name: "OneMart", short: "OM", aliases: ["onemart", "one mart"], dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 494 4649", toConfirm: true },
  { id: "botella", name: "Botella", short: "BO", aliases: ["botella"], dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5], minimumOrder: 0, phone: "+1 284 344 1850", toConfirm: true },
  { id: "mangia", name: "Mangia", short: "MG", aliases: ["mangia"], dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "", toConfirm: true },
  { id: "k-marks", name: "K-Marks", short: "KM", aliases: ["k-marks", "kmarks", "k marks", "k-marks foods"], dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5], minimumOrder: 0, phone: "+1 284 494 4856", toConfirm: true },
  { id: "bobbys", name: "Bobby's Marketplace", short: "BB", aliases: ["bobby's", "bobbys", "bobby's marketplace", "bobbys marketplace", "bobby's supermarket"], dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5], minimumOrder: 0, phone: "+1 284 494 2189", toConfirm: true },
  { id: "mr-fish", name: "Mr Fish", short: "MF", aliases: ["mr fish", "mr. fish", "sea world", "sea world (mr fish)"], dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "", toConfirm: true },
];

export function vendorFor(name: string) {
  const n = name.trim().toLowerCase();
  return KNOWN_VENDORS.find((v) => v.aliases.includes(n));
}

const has = (s: string, ...words: string[]) => words.some((w) => new RegExp(`\\b${w}`, "i").test(s));

/** The vendor sheet's categories (2/12 catalogue) → the app's nine. Mixed ones ("Meat, Seafood & Cheese")
 *  are decided by the product name. Anything new falls back on keywords, then "dry" (pantry). */
const SHEET: Record<string, Category | "mixed"> = {
  produce: "produce",
  "fresh meat": "meat", beef: "meat", lamb: "meat", pork: "meat", poultry: "meat", steak: "meat", "meat & poultry": "meat", "sausages & burgers": "meat", charcuterie: "meat", "deli & charcuterie": "meat",
  seafood: "seafood",
  "frozen fish": "frozen", "frozen fish & seafood": "frozen", "frozen food": "frozen", "frozen meat": "frozen", "frozen poultry": "frozen",
  dairy: "dairy", "dairy & eggs": "dairy", "dairy & cheese": "dairy", cheese: "dairy", "butter & spreads": "dairy",
  "bakery & frozen": "mixed", "meat, seafood & cheese": "mixed", "cheese & deli": "mixed", "deli & snacks": "dry",
  pantry: "dry", "dry pantry": "dry", "condiments, oils & pantry": "dry", "pasta & sauces": "dry", "seeds & baking": "dry", "spreads, desserts & toppings": "dry", "coffee, tea & breakfast": "dry", "paper products": "dry",
  beer: "beverage", beverages: "beverage", juice: "beverage", "mixers & syrups": "beverage", "soft drinks": "beverage", water: "beverage", "seltzer & cider": "beverage", "ready to drink": "beverage",
  spirits: "wine_spirits", rum: "wine_spirits", gin: "wine_spirits", vodka: "wine_spirits", whisky: "wine_spirits", "tequila & mezcal": "wine_spirits", "brandy & cognac": "wine_spirits",
  "liqueurs & vermouth": "wine_spirits", "port & sherry": "wine_spirits", sake: "wine_spirits", wine: "wine_spirits",
};

export function categoryFor(r: CatalogRow): Category {
  const c = `${r.category ?? ""}`.trim().toLowerCase();
  const known = SHEET[c] ?? (c.startsWith("wine") ? "wine_spirits" : undefined);
  if (known && known !== "mixed") return known;
  if (known === "mixed") return fromName(r.product) ?? fromCategory(c) ?? "dry";
  return fromCategory(c) ?? fromName(`${c} ${r.product}`) ?? "dry";
}

function fromCategory(c: string): Category | null {
  if (has(c, "equipment", "disposable", "supplies", "uniform", "consumable", "hardware", "dinnerware", "cleaning", "packaging")) return "supplies";
  if (has(c, "frozen")) return "frozen";
  if (has(c, "wine", "spirit", "liquor", "rum", "vodka", "gin", "whisk", "tequila", "champagne", "sparkling", "vermouth", "sake", "liqueur", "prosecco", "port", "sherry", "brandy", "cognac")) return "wine_spirits";
  if (has(c, "beer", "water", "soda", "juice", "beverage", "drink", "mixer", "seltzer", "cider")) return "beverage";
  if (has(c, "seafood", "fish", "shellfish")) return "seafood";
  if (has(c, "meat", "poultry", "beef", "pork", "lamb", "chicken", "steak", "charcuterie", "deli")) return "meat";
  if (has(c, "dairy", "cheese", "butter", "egg", "milk", "cream", "yogurt")) return "dairy";
  if (has(c, "produce", "fruit", "vegetable", "herb", "salad")) return "produce";
  if (has(c, "bakery", "bread", "pastr", "viennoiserie")) return "bakery";
  return null;
}

function fromName(all: string): Category | null {
  if (has(all, "frozen")) return "frozen";
  if (has(all, "wine", "rum", "vodka", "gin", "whisk", "tequila", "champagne", "prosecco", "cognac", "liqueur")) return "wine_spirits";
  if (has(all, "beer", "lager", "water", "soda", "juice")) return "beverage";
  if (has(all, "salmon", "shrimp", "snapper", "mahi", "tuna", "lobster", "scallop", "fish", "conch", "bottarga", "anchov", "octopus", "squid", "calamari")) return "seafood";
  if (has(all, "beef", "pork", "lamb", "chicken", "steak", "ribeye", "sausage", "bacon", "ham", "prosciutto", "salami", "mortadella", "bresaola", "guanciale", "pancetta", "coppa", "speck", "nduja")) return "meat";
  if (has(all, "cheese", "butter", "egg", "milk", "cream", "yogurt", "brie", "mozzarella", "parmigiano", "parmesan", "pecorino", "gorgonzola", "burrata", "ricotta", "mascarpone", "grana", "taleggio", "provolone")) return "dairy";
  if (has(all, "bread", "baguette", "croissant", "brioche", "pastry", "pain", "focaccia", "ciabatta")) return "bakery";
  if (has(all, "lime", "lemon", "tomato", "onion", "lettuce", "romaine", "avocado", "potato", "pepper", "herb", "basil", "cilantro")) return "produce";
  return null;
}

const money = (s?: string) => {
  if (!s) return null;
  const n = Number(String(s).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60);

export type MapResult = { ok: true; product: Product; flag?: string } | { ok: false; reason: string };

/** One sheet row → one app product. Unit price wins (kitchens buy single items too); case price when that's all there is. */
export function mapRow(r: CatalogRow): MapResult {
  const v = vendorFor(r.vendor);
  if (!v) return { ok: false, reason: `Unknown vendor “${r.vendor}”` };
  const name = (r.product ?? "").trim();
  if (!name) return { ok: false, reason: "No product name" };
  const category = categoryFor(r);
  const size = (r.size ?? "").trim();
  const packQty = Number(r.pack_qty) > 1 ? Number(r.pack_qty) : 1;
  const unitPrice = money(r.unit_price);
  const casePrice = money(r.case_price);
  const pt = `${r.price_type ?? ""} ${size}`.toLowerCase();
  const byWeight = /\b(per\s*lb|\/\s*lb|per\s*pound|per\s*kg|\/\s*kg)\b/.test(pt);

  let price: number;
  let unit: string;
  let pack: string;
  const caseFirst = casePrice !== null && packQty > 1 && category === "beverage"; // beer, water, soft drinks: hotels buy cases
  const unitIsCase = /unit\s*=\s*case/.test(pt); // the sheet's "case price; unit = case/pack" rows
  const perOz = /\bper\s*oz\b/.test(pt);
  if (caseFirst) {
    price = casePrice;
    unit = "case";
    pack = `Case of ${packQty}${size ? ` × ${size}` : ""}`;
  } else if (unitPrice !== null && unitIsCase) {
    price = unitPrice;
    unit = "case";
    pack = size ? `Case, ${size}` : "Case";
  } else if (unitPrice !== null && perOz) {
    price = unitPrice;
    unit = "oz";
    pack = "per oz";
  } else if (unitPrice !== null) {
    price = unitPrice;
    unit = byWeight ? (/kg/.test(pt) ? "kg" : "lb") : category === "wine_spirits" ? "bottle" : "each";
    pack = byWeight ? (/kg/.test(pt) ? "per kg" : "per lb") : size || "Each";
  } else if (casePrice !== null) {
    price = casePrice;
    unit = "case";
    pack = packQty > 1 ? `Case of ${packQty}${size ? ` × ${size}` : ""}` : size ? `Case, ${size}` : "Case";
  } else {
    return { ok: false, reason: "No price" };
  }
  const sku = (r.sku ?? "").trim() || slug(`${name} ${size}`);
  const id = `${v.short.toLowerCase()}-${slug(sku)}`;
  const heavy = unit === "case" && (category === "beverage" || category === "wine_spirits") || /\b([2-9]\d|\d{3})\s*lb\b/i.test(size) || /\b(1\d|[2-9]\d)\s*kg\b/i.test(size);
  const note = (r.notes ?? "").trim();
  const code = (r.barcode ?? "").replace(/\D/g, "");
  const barcode = /^\d{8}$|^\d{12,14}$/.test(code) ? code : undefined;
  return {
    ok: true,
    product: { id, vendorId: v.id, name, sku, category, pack, unit, price, catchWeight: byWeight && unit !== "case", heavy, availability: "in", ...(barcode ? { barcode } : {}) },
    flag: note || undefined,
  };
}

/** Minimal CSV reader (quotes, doubled quotes, commas and newlines inside quotes). */
export function parseCsv(text: string): CatalogRow[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  const keys = head.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])) as unknown as CatalogRow);
}

export interface ImportPlan {
  products: Product[];
  vendors: typeof KNOWN_VENDORS;
  skipped: { row: number; vendor: string; product: string; reason: string }[];
  flagged: { id: string; name: string; note: string }[];
  byVendor: Record<string, number>;
}

/** The whole file → products to upsert, vendors they need, and what was skipped or needs checking. */
export function planImport(rows: CatalogRow[]): ImportPlan {
  const products = new Map<string, Product>();
  const skipped: ImportPlan["skipped"] = [];
  const flagged: ImportPlan["flagged"] = [];
  rows.forEach((r, i) => {
    const m = mapRow(r);
    if (!m.ok) return skipped.push({ row: i + 2, vendor: r.vendor, product: r.product, reason: m.reason });
    let p = m.product;
    // Same vendor + SKU twice in a file: keep the first, make the second unique.
    if (products.has(p.id)) p = { ...p, id: `${p.id}-${i + 2}`, sku: `${p.sku}-${i + 2}` };
    products.set(p.id, p);
    if (m.flag) flagged.push({ id: p.id, name: p.name, note: m.flag });
  });
  const list = [...products.values()];
  const ids = new Set(list.map((p) => p.vendorId));
  const byVendor: Record<string, number> = {};
  for (const p of list) byVendor[p.vendorId] = (byVendor[p.vendorId] ?? 0) + 1;
  return { products: list, vendors: KNOWN_VENDORS.filter((v) => ids.has(v.id)), skipped, flagged, byVendor };
}

export type { DropPoint, Weekday };
