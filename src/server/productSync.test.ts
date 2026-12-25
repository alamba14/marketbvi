import { describe, expect, it } from "vitest";
import { freshDb } from "@/data/supabase/testDb";
import { vendorProducts } from "@/data/supabase/vendorProducts";
import { applyHeld, connectSync, dueSyncs, getSync, normalizeSource, readPlan, runSync, type Fetcher } from "./productSync";

// A pretend Shopify shop: its product list, page by page, as /products.json serves it.
function shop(products: object[], opts: { status?: number; redirectTo?: string } = {}): Fetcher & { calls: string[] } {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    if (opts.redirectTo) return new Response(null, { status: 302, headers: { location: opts.redirectTo } });
    if (opts.status) return new Response("nope", { status: opts.status });
    const page = Number(new URL(url).searchParams.get("page"));
    const size = Number(new URL(url).searchParams.get("limit"));
    return Response.json({ products: products.slice((page - 1) * size, page * size) });
  }) as Fetcher & { calls: string[] };
  f.calls = calls;
  return f;
}
const v = (handle: string, title: string, price: string, available = true) => ({ handle, title, variants: [{ price, available, option1: "Default Title" }] });
const tico = { id: "tico", short: "TI" };
const who = { userId: "u-1", name: "TICO office" };

describe("automatic sync from a vendor's Shopify shop (founder 20/12)", () => {
  it("connect, then each morning: small changes go live, big price moves and missing products wait, the vendor approves", async () => {
    const { sql } = await freshDb({ seed: true });
    const before = await vendorProducts(sql, "tico");
    const src = normalizeSource("shopify", "https://www.ticobvi.com/collections/all");
    expect(src).toEqual({ kind: "shopify", url: "www.ticobvi.com" });

    // Connect: the vendor checked the list and saves it; it becomes their list here.
    const list = [v("house-rum", "House Rum - 750ml", "20.00"), v("lime-cordial", "Lime Cordial - 1L", "8.00"), v("bitters", "Bitters - 200ml", "9.50")];
    const r = await connectSync(sql, tico, src, who, false, shop(list));
    expect(r.added).toBe(3);
    let s = (await getSync(sql, "tico"))!;
    expect(s).toMatchObject({ enabled: true, lastStatus: "ok", held: null, lastCounts: { added: 3, missing: before.length } });

    // Next morning in Shopify: rum +10% (live), cordial out of stock (live), bitters +50% (waits), a new syrup (live).
    // The old products that were never in the shop: kept when connecting, so not asked about again (QA 25/12).
    const next = [v("house-rum", "House Rum - 750ml", "22.00"), v("lime-cordial", "Lime Cordial - 1L", "8.00", false), v("bitters", "Bitters - 200ml", "14.25"), v("syrup", "Cane Syrup - 1L", "6.00")];
    s = await runSync(sql, tico, shop(next), new Date("2026-12-21T09:05:00Z"));
    expect(s.lastStatus).toBe("ok");
    expect(s.lastCounts).toEqual({ added: 1, changed: 2, held: 1, missing: 0 });
    const now = await vendorProducts(sql, "tico");
    const by = (sku: string) => now.find((p) => p.sku === sku)!;
    expect(by("house-rum").price).toBe(22);
    expect(by("lime-cordial").availability).toBe("out");
    expect(by("bitters").price).toBe(9.5); // held: kitchens still see the old price
    expect(by("syrup").price).toBe(6);
    expect(s.held!.change.map((c) => [c.after.name, c.before.price, c.after.price])).toEqual([["Bitters", 9.5, 14.25]]);

    // The vendor approves the held price; the products they kept stay.
    await applyHeld(sql, "tico", who, true);
    const after = await vendorProducts(sql, "tico");
    expect(after.find((p) => p.sku === "bitters")!.price).toBe(14.25);
    expect(after.length).toBe(before.length + 4);
    expect((await getSync(sql, "tico"))!.held).toBeNull();
    // Every change is in the vendor's product log, the automatic ones under "Shopify sync".
    const log = await sql.query<{ by_name: string }>("select distinct by_name from product_changes where vendor_id = 'tico'");
    expect(log.map((x) => x.by_name).sort()).toEqual(["Shopify sync", "TICO office"]);
  });

  it("never overrides what the vendor set by hand: 'Running low' and 'Out' stay, kept products aren't asked about again (QA 25/12)", async () => {
    const { sql } = await freshDb({ seed: true });
    const src = normalizeSource("shopify", "ticobvi.com");
    const list = [v("house-rum", "House Rum - 750ml", "20.00"), v("lime-cordial", "Lime Cordial - 1L", "8.00"), v("bitters", "Bitters - 200ml", "9.50")];
    await connectSync(sql, tico, src, who, true, shop(list));
    const id = async (sku: string) => (await vendorProducts(sql, "tico")).find((p) => p.sku === sku)!;
    // By hand here: rum running low, cordial out.
    await sql.query("update products set availability = 'low' where id = $1", [(await id("house-rum")).id]);
    await sql.query("update products set availability = 'out' where id = $1", [(await id("lime-cordial")).id]);
    // The shop says all available: nothing changes.
    let s = await runSync(sql, tico, shop(list), new Date("2026-12-21T09:05:00Z"));
    expect(s.lastCounts).toMatchObject({ changed: 0 });
    expect((await id("house-rum")).availability).toBe("low");
    expect((await id("lime-cordial")).availability).toBe("out");
    // The shop sells out of bitters (out here), then restocks: back in stock by itself. The cordial stays out.
    await runSync(sql, tico, shop([list[0], list[1], v("bitters", "Bitters - 200ml", "9.50", false)]), new Date("2026-12-22T09:05:00Z"));
    expect((await id("bitters")).availability).toBe("out");
    await runSync(sql, tico, shop(list), new Date("2026-12-23T09:05:00Z"));
    expect((await id("bitters")).availability).toBe("in");
    expect((await id("lime-cordial")).availability).toBe("out");
    // Bitters taken off the shop: asked once; the vendor keeps it; the next morning it isn't asked again.
    s = await runSync(sql, tico, shop(list.slice(0, 2)), new Date("2026-12-24T09:05:00Z"));
    expect(s.held!.missing.map((m) => m.name)).toEqual(["Bitters"]);
    await applyHeld(sql, "tico", who, false);
    s = await runSync(sql, tico, shop(list.slice(0, 2)), new Date("2026-12-25T09:05:00Z"));
    expect(s.held).toBeNull();
    expect((await id("bitters")).availability).toBe("in");
  });

  it("a shop that doesn't share its list, or redirects to a private machine: nothing changes, the reason is shown", async () => {
    const { sql } = await freshDb({ seed: true });
    const live = await vendorProducts(sql, "tico");
    await expect(readPlan({ kind: "shopify", url: "shop.example.com" }, live, tico, shop([], { status: 404 }))).rejects.toThrow("doesn't share its product list");
    await expect(readPlan({ kind: "shopify", url: "shop.example.com" }, live, tico, shop([], { redirectTo: "https://127.0.0.1/admin" }))).rejects.toThrow("public web address");
    await expect(readPlan({ kind: "shopify", url: "shop.example.com" }, live, tico, shop([]))).rejects.toThrow("No products found");

    await connectSync(sql, tico, { kind: "shopify", url: "shop.example.com" }, who, false, shop([v("a", "A", "1.00")]));
    const s = await runSync(sql, tico, shop([], { status: 500 }), new Date("2026-12-21T09:05:00Z"));
    expect(s).toMatchObject({ lastStatus: "error", lastMessage: expect.stringContaining("try again tomorrow") });
    expect((await vendorProducts(sql, "tico")).find((p) => p.sku === "a")).toBeTruthy();
  });

  it("reads every page of a big shop", async () => {
    const { sql } = await freshDb({ seed: true });
    const many = Array.from({ length: 260 }, (_, i) => v(`item-${i}`, `Item ${i}`, "2.00"));
    const f = shop(many);
    const plan = await readPlan({ kind: "shopify", url: "big.example.com" }, [], tico, f);
    expect(plan.add).toHaveLength(260);
    expect(f.calls).toEqual(["https://big.example.com/products.json?limit=250&page=1", "https://big.example.com/products.json?limit=250&page=2"]);
  });

  it("a spreadsheet link: a Google Sheet shared as a web page is explained; a CSV is read like an upload", async () => {
    const { sql } = await freshDb({ seed: true });
    const page = (async () => new Response("<!DOCTYPE html><html>sign in</html>", { status: 200 })) as Fetcher;
    await expect(readPlan({ kind: "sheet", url: "https://docs.google.com/spreadsheets/d/x/export?format=csv" }, [], tico, page)).rejects.toThrow("Anyone with the link");
    const csv = (async () => new Response("code,product,category,pack,unit,price,stock\n,House Bitters,Wine & spirits,200 ml,bottle,9.50,In stock\n")) as Fetcher;
    const plan = await readPlan({ kind: "sheet", url: "https://vendor.example.com/prices.csv" }, await vendorProducts(sql, "tico"), tico, csv);
    expect(plan.add.map((p) => p.name)).toEqual(["House Bitters"]);
  });

  it("each morning's due list: connected vendors that haven't run since 5 am", async () => {
    const { sql } = await freshDb({ seed: true });
    await connectSync(sql, tico, { kind: "shopify", url: "shop.example.com" }, who, false, shop([v("a", "A", "1.00")]));
    await sql.query("update vendor_syncs set last_run_at = '2026-12-20T09:00:00Z'");
    expect(await dueSyncs(sql, new Date("2026-12-21T08:00:00Z"))).toEqual([]); // 4 am Tortola
    expect(await dueSyncs(sql, new Date("2026-12-21T09:30:00Z"))).toEqual([tico]);
    await sql.query("update vendor_syncs set enabled = false");
    expect(await dueSyncs(sql, new Date("2026-12-21T09:30:00Z"))).toEqual([]);
  });
});
