// Automatic product sync (founder 20/12): a vendor's prices and stock follow their own system every morning.
// Pure: where to read (a Shopify shop or a spreadsheet link), Shopify's product list → our sheet rows, and which
// changes go live by themselves and which wait for the vendor. Fetching and saving are in src/server/productSync.ts.
import { todayISO, tortolaInstant } from "./dates";
import { syncSettings } from "./settings";
import { shopifyCategory, splitTitle } from "./shopifySheet";
import type { Change, SheetPlan } from "./vendorSheet";

export type SyncKind = "shopify" | "sheet";
export interface SyncSource {
  kind: SyncKind;
  /** Shopify: the shop's host ("mangiabvi.com"). Sheet: the address to read. */
  url: string;
}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localdomain)$/i;
const IP_LITERAL = /^(\d{1,3}(\.\d{1,3}){3}|\[?[0-9a-f:]+\]?)$/i;

/** A public https address we may read, or the reason not to (no private machines, no bare IP addresses). */
export function safeUrl(input: string): { ok: true; url: URL } | { ok: false; why: string } {
  let u: URL;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return { ok: false, why: "That doesn't look like a web address" };
  }
  if (u.protocol !== "https:") return { ok: false, why: "Use the https:// address" };
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || PRIVATE_HOST.test(host) || IP_LITERAL.test(host)) return { ok: false, why: "Use the shop's or file's public web address" };
  if (u.username || u.password) return { ok: false, why: "Use the address without a username or password" };
  return { ok: true, url: u };
}

/** "mangiabvi.com", "https://www.mangiabvi.com/collections/wine" or "mangia.myshopify.com" → the shop's host. */
export function shopHost(input: string): string {
  const s = safeUrl(input);
  if (!s.ok) throw new Error(s.why);
  return s.url.hostname.toLowerCase();
}

export const shopifyPageUrl = (host: string, page: number, s = syncSettings) => `https://${host}/products.json?limit=${s.shopifyPageSize}&page=${page}`;

/** A Google Sheets link as people share it → the address that downloads it as CSV. Other links are read as they are
 *  (a CSV or Excel file anyone with the link can open: OneDrive, Dropbox, the vendor's own system). */
export function sheetDownloadUrl(input: string): string {
  const s = safeUrl(input);
  if (!s.ok) throw new Error(s.why);
  const u = s.url;
  if (u.hostname === "docs.google.com") {
    const pub = u.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)/);
    if (pub) return `https://docs.google.com/spreadsheets/d/e/${pub[1]}/pub?output=csv${u.searchParams.get("gid") ? `&gid=${u.searchParams.get("gid")}` : ""}`;
    const id = u.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
    if (id) {
      const gid = u.searchParams.get("gid") ?? u.hash.match(/gid=(\d+)/)?.[1];
      return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
    }
  }
  return u.toString();
}

/** One product as Shopify's public product list gives it (only the fields we read). */
export interface ShopifyFeedProduct {
  handle: string;
  title: string;
  product_type?: string;
  options?: { name: string }[];
  variants: { title?: string; price: string | number; available?: boolean; option1?: string | null; option2?: string | null; option3?: string | null }[];
}

/** Shopify's public product list → our sheet rows, with the same codes as a Shopify export upload (the Handle, and
 *  the option values for a variant), so an upload and the sync always match the same products. */
export function fromShopifyFeed(products: ShopifyFeedProduct[]): { row: number; r: Record<string, string> }[] {
  const out: { row: number; r: Record<string, string> }[] = [];
  products.forEach((p, i) => {
    const { name, pack } = splitTitle(p.title || p.handle);
    const category = shopifyCategory("", p.title) ?? "";
    for (const v of p.variants ?? []) {
      const options = [v.option1, v.option2, v.option3].filter((o): o is string => !!o && o !== "Default Title");
      out.push({
        row: i + 1,
        r: {
          code: options.length ? `${p.handle}/${options.join("/")}` : p.handle,
          product: name,
          category,
          pack: [pack, ...options].filter(Boolean).join(" · "),
          price: String(v.price ?? ""),
          stock: v.available === false ? "Out" : "In stock",
        },
      });
    }
  });
  return out;
}

/** A price moving more than the setting (up or down): the vendor checks it first. */
export const bigMove = (c: Change, s = syncSettings) => c.before.price > 0 && Math.abs(c.after.price - c.before.price) > c.before.price * s.holdPriceChangeOver + 0.004;

/**
 * What a daily run does by itself: new products, stock, names and packs, and prices moving less than 20%.
 * What waits for the vendor: bigger price moves (a wrong price in their system should never reach a kitchen
 * overnight) and products no longer in their system (never removed by themselves).
 */
export function splitForSync(plan: SheetPlan, s = syncSettings): { apply: Pick<SheetPlan, "add" | "change">; held: { change: Change[]; missing: { id: string; name: string; pack: string }[] } } {
  const held = plan.change.filter((c) => bigMove(c, s));
  return {
    apply: { add: plan.add, change: plan.change.filter((c) => !bigMove(c, s)) },
    held: { change: held, missing: plan.missing.map((p) => ({ id: p.id, name: p.name, pack: p.pack })) },
  };
}

/** What the sync remembers between mornings (vendor_syncs.kept_ids / sync_out_ids). */
export interface SyncMemory {
  /** Products the vendor kept although they're not in their shop: not asked about again. */
  kept: string[];
  /** Products the sync itself marked "Out": only these come back in stock by themselves. */
  syncOut: string[];
}

/**
 * Shopify only says "available" or not, so a shop never overrides what the vendor set by hand here (QA 25/12):
 * - "Running low" set here stays while the shop says available.
 * - "Out" set here stays until the vendor changes it; an "Out" that came from the shop goes back in stock with it.
 * - Products the vendor chose to keep are not listed as missing again.
 * A spreadsheet has its own stock column (with "Low"), so it is followed as it is; only the kept list applies.
 */
export function respectVendorChoices(plan: SheetPlan, mem: SyncMemory, kind: SyncKind): { plan: SheetPlan; mem: SyncMemory } {
  const kept = new Set(mem.kept);
  const syncOut = new Set(mem.syncOut);
  const missing = plan.missing.filter((p) => !kept.has(p.id));
  if (kind !== "shopify") return { plan: { ...plan, missing }, mem: { kept: [...kept], syncOut: [...syncOut] } };
  const change: Change[] = [];
  let unchanged = plan.unchanged;
  for (const c of plan.change) {
    let after = c.after;
    const was = c.before.availability;
    if (after.availability === "out") {
      if (was !== "out") syncOut.add(c.id); // the shop says sold out
    } else if (was === "low" || (was === "out" && !syncOut.has(c.id))) {
      after = { ...after, availability: was }; // set here by hand: kept
      if (was === "low") syncOut.delete(c.id);
    } else if (was === "out") syncOut.delete(c.id); // back in stock in the shop
    const same = (Object.keys(after) as (keyof typeof after)[]).every((k) => after[k] === c.before[k]);
    if (same) unchanged++;
    else change.push(after === c.after ? c : { ...c, after });
  }
  for (const p of plan.add) if (p.availability === "out") syncOut.add(p.id);
  return { plan: { ...plan, change, missing, unchanged }, mem: { kept: [...kept], syncOut: [...syncOut] } };
}

/** "Every morning from 5 am": due when it hasn't run since this morning's start time (Tortola). */
export function syncDue(lastRunAt: string | null, now: Date, s = syncSettings): boolean {
  const start = tortolaInstant(todayISO(now), s.runFrom).getTime();
  if (now.getTime() < start) return false;
  return !lastRunAt || Date.parse(lastRunAt) < start;
}
