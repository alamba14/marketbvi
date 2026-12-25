// Automatic product sync (founder 20/12): reads a vendor's Shopify shop or spreadsheet link, and keeps their products
// in step every morning. Server only. The rules (what goes live by itself, what waits) are in src/domain/productSync.ts;
// the matching is the products sheet's (planRows / planSheet), so an upload and the sync always agree.
import { parseCsvTable } from "@/domain/catalogImport";
import { fromShopifyFeed, respectVendorChoices, safeUrl, sheetDownloadUrl, shopHost, shopifyPageUrl, splitForSync, syncDue, type ShopifyFeedProduct, type SyncKind, type SyncSource } from "@/domain/productSync";
import { syncSettings } from "@/domain/settings";
import type { Product } from "@/domain/types";
import { planRows, planSheet, uploadCsv, type Change, type SheetPlan } from "@/domain/vendorSheet";
import { applyVendorPlan, vendorProducts, type Who } from "@/data/supabase/vendorProducts";
import type { Sql } from "@/data/supabase/pgStore";
import { looksLikeXlsx, readXlsx } from "@/lib/xlsx";

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface Held {
  at: string;
  change: Change[];
  missing: { id: string; name: string; pack: string }[];
}
export interface SyncState {
  vendorId: string;
  kind: SyncKind;
  url: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: "ok" | "error" | null;
  lastMessage: string | null;
  lastCounts: { added: number; changed: number; held: number; missing: number } | null;
  held: Held | null;
  kept: string[];
  syncOut: string[];
}

type Row = Record<string, unknown>;
const json = <T>(v: unknown): T | null => (v == null ? null : ((typeof v === "string" ? JSON.parse(v) : v) as T));
const toState = (r: Row): SyncState => ({
  vendorId: String(r.vendor_id),
  kind: r.kind as SyncKind,
  url: String(r.url),
  enabled: !!r.enabled,
  lastRunAt: r.last_run_at ? new Date(r.last_run_at as string).toISOString() : null,
  lastStatus: (r.last_status as SyncState["lastStatus"]) ?? null,
  lastMessage: (r.last_message as string | null) ?? null,
  lastCounts: json(r.last_counts),
  held: json(r.held),
  kept: (r.kept_ids as string[] | null) ?? [],
  syncOut: (r.sync_out_ids as string[] | null) ?? [],
});

export async function getSync(sql: Sql, vendorId: string): Promise<SyncState | null> {
  const [r] = await sql.query<Row>("select * from vendor_syncs where vendor_id = $1", [vendorId]);
  return r ? toState(r) : null;
}

/** The source as the vendor typed it → what we store (the shop's host, or the sheet's download address). */
export function normalizeSource(kind: SyncKind, input: string): SyncSource {
  if (kind === "shopify") return { kind, url: shopHost(input) };
  return { kind, url: sheetDownloadUrl(input) };
}

/** GET a public address: https only, every redirect checked again (never to a private machine), time and size capped. */
async function get(url: string, fetcher: Fetcher, s = syncSettings): Promise<Response> {
  let next = url;
  for (let hop = 0; hop < 4; hop++) {
    const ok = safeUrl(next);
    if (!ok.ok) throw new Error(ok.why);
    const res = await fetcher(ok.url.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(s.fetchTimeoutMs),
      headers: { "user-agent": "MarketBVI product sync (+https://marketbvi.vercel.app)", accept: "application/json, text/csv, */*" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      next = new URL(res.headers.get("location")!, ok.url).toString();
      continue;
    }
    if (Number(res.headers.get("content-length") ?? 0) > s.maxBytes) throw new Error("That file is too big (over 5 MB)");
    return res;
  }
  throw new Error("That address redirects too many times");
}

/** Read the vendor's system and compare it with their products here. Nothing is saved. */
export async function readPlan(src: SyncSource, live: Product[], vendor: { id: string; short: string }, fetcher: Fetcher = fetch, s = syncSettings): Promise<SheetPlan> {
  if (src.kind === "shopify") {
    const all: ShopifyFeedProduct[] = [];
    for (let page = 1; page <= s.shopifyMaxPages; page++) {
      const res = await get(shopifyPageUrl(src.url, page, s), fetcher, s);
      if (res.status === 404 || res.status === 401 || res.status === 403)
        throw new Error(`${src.url} doesn't share its product list. Check it's the shop's web address (the one customers use), or send your Shopify export instead.`);
      if (!res.ok) throw new Error(`${src.url} didn't answer (error ${res.status}). We'll try again tomorrow morning.`);
      const body = (await res.json().catch(() => null)) as { products?: ShopifyFeedProduct[] } | null;
      if (!body || !Array.isArray(body.products)) throw new Error(`${src.url} doesn't look like a Shopify shop`);
      all.push(...body.products);
      if (body.products.length < s.shopifyPageSize) break;
    }
    if (!all.length) throw new Error(`No products found at ${src.url}. Are they shown on the online shop?`);
    return planRows(fromShopifyFeed(all), live, vendor, { shopify: true });
  }
  const res = await get(src.url, fetcher, s);
  if (!res.ok) throw new Error(`The spreadsheet link didn't open (error ${res.status}). Check that anyone with the link can view it.`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > s.maxBytes) throw new Error("That file is too big (over 5 MB)");
  if (looksLikeXlsx(buf)) return planSheet(uploadCsv(await readXlsx(buf)), live, vendor);
  const text = new TextDecoder().decode(buf);
  if (/^\s*<(!doctype|html)/i.test(text))
    throw new Error("That link opens a web page, not a spreadsheet. In Google Sheets: Share → General access → Anyone with the link (Viewer), then copy the link again.");
  return planSheet(uploadCsv(parseCsvTable(text)), live, vendor);
}

const syncWho = (kind: SyncKind): Who => ({ userId: "sync", name: kind === "shopify" ? "Shopify sync" : "Spreadsheet sync" });

/** Connecting = the first sync, which the vendor has just checked: everything goes live (missing products only if
 *  they ticked it), and from tomorrow it runs by itself. */
export async function connectSync(sql: Sql, vendor: { id: string; short: string }, src: SyncSource, who: Who, removeMissing: boolean, fetcher: Fetcher = fetch) {
  const live = await vendorProducts(sql, vendor.id);
  const plan = await readPlan(src, live, vendor, fetcher);
  const r = await applyVendorPlan(sql, vendor.id, { add: plan.add, change: plan.change, remove: removeMissing ? plan.missing : [] }, who);
  const counts = { added: r.added, changed: r.changed, held: 0, missing: removeMissing ? 0 : plan.missing.length };
  await sql.query(
    `insert into vendor_syncs (vendor_id, kind, url, enabled, last_run_at, last_status, last_message, last_counts, held, created_by, kept_ids, sync_out_ids)
     values ($1, $2, $3, true, now(), 'ok', null, $4::jsonb, null, $5, $6::text[], '{}')
     on conflict (vendor_id) do update set kind = excluded.kind, url = excluded.url, enabled = true, last_run_at = now(), last_status = 'ok',
       last_message = null, last_counts = excluded.last_counts, held = null, kept_ids = excluded.kept_ids, sync_out_ids = '{}', updated_at = now()`,
    // Products they kept on connecting (not in their shop): not asked about again every morning.
    [vendor.id, src.kind, src.url, JSON.stringify(counts), who.name, removeMissing ? [] : plan.missing.map((p) => p.id)],
  );
  return { ...r, problems: plan.problems.length };
}

/** A daily run (or "Sync now"): small changes go live, big price moves and missing products wait for the vendor. */
export async function runSync(sql: Sql, vendor: { id: string; short: string }, fetcher: Fetcher = fetch, now = new Date()): Promise<SyncState> {
  const state = await getSync(sql, vendor.id);
  if (!state) throw new Error("This vendor isn't connected");
  try {
    const live = await vendorProducts(sql, vendor.id);
    const read = await readPlan(state, live, vendor, fetcher);
    const { plan, mem } = respectVendorChoices(read, { kept: state.kept, syncOut: state.syncOut }, state.kind);
    const { apply, held } = splitForSync(plan);
    const r = apply.add.length || apply.change.length ? await applyVendorPlan(sql, vendor.id, apply, syncWho(state.kind)) : { added: 0, changed: 0 };
    const waiting: Held | null = held.change.length || held.missing.length ? { at: now.toISOString(), ...held } : null;
    const counts = { added: r.added, changed: r.changed, held: held.change.length, missing: held.missing.length };
    const msg = plan.problems.length ? `${plan.problems.length} item${plan.problems.length === 1 ? "" : "s"} skipped: ${plan.problems.slice(0, 3).map((p) => p.text).join("; ")}` : null;
    await sql.query(
      `update vendor_syncs set last_run_at = $2, last_status = 'ok', last_message = $3, last_counts = $4::jsonb, held = $5::jsonb, kept_ids = $6::text[], sync_out_ids = $7::text[], updated_at = now() where vendor_id = $1`,
      [vendor.id, now.toISOString(), msg, JSON.stringify(counts), waiting ? JSON.stringify(waiting) : null, mem.kept, mem.syncOut],
    );
  } catch (e) {
    // Tried today: the next try is tomorrow morning (or "Sync now"). The vendor and the order desk see why.
    await sql.query(`update vendor_syncs set last_run_at = $2, last_status = 'error', last_message = $3, updated_at = now() where vendor_id = $1`, [
      vendor.id,
      now.toISOString(),
      e instanceof Error ? e.message.slice(0, 300) : "The sync failed",
    ]);
  }
  return (await getSync(sql, vendor.id))!;
}

/** The vendor's OK on what the sync held back: the price moves go live; missing products are removed if they say so. */
export async function applyHeld(sql: Sql, vendorId: string, who: Who, removeMissing: boolean) {
  const state = await getSync(sql, vendorId);
  if (!state?.held) return { added: 0, changed: 0, removed: 0, bigRises: 0 };
  const ids = new Set(state.held.missing.map((m) => m.id));
  const remove = removeMissing ? (await vendorProducts(sql, vendorId)).filter((p) => ids.has(p.id)) : [];
  const r = await applyVendorPlan(sql, vendorId, { add: [], change: state.held.change, remove }, who);
  // Kept (not removed): not asked about again every morning.
  const kept = removeMissing ? state.kept : [...new Set([...state.kept, ...ids])];
  await sql.query("update vendor_syncs set held = null, kept_ids = $2::text[], updated_at = now() where vendor_id = $1", [vendorId, kept]);
  return r;
}

/** Keep the prices as they are here: the held changes are dropped (the next run brings them back if still different). */
export async function dismissHeld(sql: Sql, vendorId: string) {
  const state = await getSync(sql, vendorId);
  const kept = [...new Set([...(state?.kept ?? []), ...(state?.held?.missing.map((m) => m.id) ?? [])])];
  await sql.query("update vendor_syncs set held = null, kept_ids = $2::text[], updated_at = now() where vendor_id = $1", [vendorId, kept]);
}

export async function disconnectSync(sql: Sql, vendorId: string) {
  await sql.query("update vendor_syncs set enabled = false, updated_at = now() where vendor_id = $1", [vendorId]);
}

/** Vendors whose sync hasn't run since this morning's start time, longest-waiting first. */
export async function dueSyncs(sql: Sql, now = new Date()): Promise<{ id: string; short: string }[]> {
  const rows = await sql.query<Row>(
    "select s.vendor_id, s.last_run_at, v.short from vendor_syncs s join vendors v on v.id = s.vendor_id where s.enabled order by s.last_run_at nulls first",
  );
  return rows
    .filter((r) => syncDue(r.last_run_at ? new Date(r.last_run_at as string).toISOString() : null, now))
    .map((r) => ({ id: String(r.vendor_id), short: String(r.short) }));
}
