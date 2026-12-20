import { describe, expect, it } from "vitest";
import { bigMove, fromShopifyFeed, safeUrl, sheetDownloadUrl, shopHost, splitForSync, syncDue } from "./productSync";
import { fromShopify } from "./shopifySheet";
import { planRows, type Change, type SheetPlan } from "./vendorSheet";
import type { Product } from "./types";

describe("where a sync reads from (founder 20/12)", () => {
  it("only public https addresses: no private machines, bare IP addresses or passwords in links", () => {
    expect(safeUrl("mangiabvi.com").ok).toBe(true);
    for (const bad of ["http://mangiabvi.com", "https://localhost/x", "https://10.0.0.5/products.json", "https://[::1]/", "https://intranet/", "https://a:b@shop.com/", "https://db.internal/", "not a url at all"])
      expect(safeUrl(bad).ok, bad).toBe(false);
  });

  it("a shop address however it's typed → the shop's host", () => {
    expect(shopHost("Mangiabvi.com")).toBe("mangiabvi.com");
    expect(shopHost("https://www.mangiabvi.com/collections/wine?page=2")).toBe("www.mangiabvi.com");
    expect(shopHost("mangia.myshopify.com")).toBe("mangia.myshopify.com");
    expect(() => shopHost("http://mangiabvi.com")).toThrow("https");
  });

  it("a Google Sheets link as people share it → its CSV download; other links as they are", () => {
    expect(sheetDownloadUrl("https://docs.google.com/spreadsheets/d/1AbC-dEf_9/edit#gid=12345")).toBe("https://docs.google.com/spreadsheets/d/1AbC-dEf_9/export?format=csv&gid=12345");
    expect(sheetDownloadUrl("https://docs.google.com/spreadsheets/d/1AbC/edit?usp=sharing")).toBe("https://docs.google.com/spreadsheets/d/1AbC/export?format=csv");
    expect(sheetDownloadUrl("https://docs.google.com/spreadsheets/d/e/2PACX-1vX/pubhtml")).toBe("https://docs.google.com/spreadsheets/d/e/2PACX-1vX/pub?output=csv");
    expect(sheetDownloadUrl("https://vendor.com/prices.xlsx")).toBe("https://vendor.com/prices.xlsx");
  });
});

describe("Shopify's product list → our rows", () => {
  const feed = [
    { handle: "taralli", title: "Taralli Crackers - 500g", variants: [{ price: "7.50", available: true, option1: "Default Title" }] },
    { handle: "pinot", title: "Pinot Grigio IGT", variants: [{ price: "12.99", available: false, option1: "Default Title" }] },
    { handle: "olive-oil", title: "Olive Oil", options: [{ name: "Size" }], variants: [{ price: "18.00", available: true, option1: "1L" }, { price: "70.00", available: true, option1: "5L" }] },
  ];

  it("same codes, names and packs as a Shopify export upload, so both always match the same products", () => {
    const rows = fromShopifyFeed(feed).map((x) => x.r);
    expect(rows).toEqual([
      { code: "taralli", product: "Taralli Crackers", category: "", pack: "500g", price: "7.50", stock: "In stock" },
      { code: "pinot", product: "Pinot Grigio IGT", category: "wine_spirits", pack: "", price: "12.99", stock: "Out" },
      { code: "olive-oil/1L", product: "Olive Oil", category: "", pack: "1L", price: "18.00", stock: "In stock" },
      { code: "olive-oil/5L", product: "Olive Oil", category: "", pack: "5L", price: "70.00", stock: "In stock" },
    ]);
    const exported = fromShopify([
      { Handle: "olive-oil", Title: "Olive Oil", "Option1 Value": "1L", "Variant Price": "18", Status: "active" },
      { Handle: "olive-oil", "Option1 Value": "5L", "Variant Price": "70" },
    ]).rows.map((x) => x.r.code);
    expect(exported).toEqual(["olive-oil/1L", "olive-oil/5L"]);
  });
});

const p = (id: string, price: number): Product => ({ id, vendorId: "mangia", sku: id, name: id, pack: "Each", category: "dry", unit: "each", price, availability: "in", catchWeight: false, heavy: false });
const change = (id: string, before: number, after: number): Change => ({ id, before: { name: id, category: "dry", pack: "Each", unit: "each", price: before, availability: "in" }, after: { name: id, category: "dry", pack: "Each", unit: "each", price: after, availability: "in" }, bigRise: false });

describe("what a morning sync does by itself", () => {
  it("applies new products, stock and price moves up to 20%; holds bigger moves (either way) and missing products", () => {
    const plan: SheetPlan = { add: [p("new", 5)], change: [change("a", 10, 11.5), change("b", 20, 10), change("c", 10, 13), change("d", 10, 12)], missing: [p("gone", 3)], problems: [], unchanged: 0 };
    const { apply, held } = splitForSync(plan);
    expect(apply.add.map((x) => x.id)).toEqual(["new"]);
    expect(apply.change.map((x) => x.id)).toEqual(["a", "d"]); // +15%, +20% exactly
    expect(held.change.map((x) => x.id)).toEqual(["b", "c"]); // −50%, +30%
    expect(held.missing).toEqual([{ id: "gone", name: "gone", pack: "Each" }]);
    expect(bigMove(change("z", 0, 5))).toBe(false); // no price before: nothing to compare
  });

  it("the sync's rows match products already here like the upload does", () => {
    const live = [{ ...p("mg-taralli", 7), name: "Taralli crackers", pack: "500 g", sku: "taralli-500-g" }];
    const plan = planRows(fromShopifyFeed([{ handle: "taralli", title: "Taralli Crackers - 500g", variants: [{ price: "7.50", available: true }] }]), live, { id: "mangia", short: "MG" }, { shopify: true });
    expect(plan.add).toEqual([]);
    expect(plan.change[0]).toMatchObject({ id: "mg-taralli", after: { price: 7.5, name: "Taralli crackers", pack: "500 g" } });
  });

  it("runs once each morning from 5 am Tortola time", () => {
    const at = (iso: string) => new Date(iso);
    expect(syncDue(null, at("2026-12-21T08:59:00Z"))).toBe(false); // 4:59 am Tortola
    expect(syncDue(null, at("2026-12-21T09:00:00Z"))).toBe(true); // 5:00 am
    expect(syncDue("2026-12-21T09:03:00Z", at("2026-12-21T15:00:00Z"))).toBe(false); // already ran this morning
    expect(syncDue("2026-12-20T09:03:00Z", at("2026-12-21T09:05:00Z"))).toBe(true); // yesterday's run
  });
});
