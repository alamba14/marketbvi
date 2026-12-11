import { describe, expect, it } from "vitest";
import { planSheet, toSheet } from "../../domain/vendorSheet";
import { createMarketService } from "../core/service";
import { mockProcessor } from "../mock/cardProcessor";
import { loadCatalog } from "./catalog";
import { pgStore } from "./pgStore";
import { applyVendorPlan, changeOne, recentBigRises, removeOne, vendorProducts } from "./vendorProducts";
import { freshDb } from "./testDb";

const who = { userId: "u-1", name: "TICO office" };

describe("vendors keep their own products (8/12)", () => {
  it("changes, adds and removes from a sheet; removed products are hidden from kitchens and come back when re-added", async () => {
    const { sql } = await freshDb({ seed: true });
    const live = await vendorProducts(sql, "tico");
    expect(live.length).toBeGreaterThan(1);
    const [first, second] = live;
    // Download → raise the first product's price 50%, leave the second off, add one.
    const lines = toSheet(live).trim().split("\n");
    const header = lines[0];
    const rows = lines.slice(1).filter((l) => !l.startsWith(`${second.sku},`) && !l.startsWith(`"${second.sku}"`));
    rows[rows.findIndex((l) => l.startsWith(first.sku))] = rows.find((l) => l.startsWith(first.sku))!.replace(/,[\d.]+,(In stock)/, `,${(first.price * 1.5).toFixed(2)},$1`);
    rows.push(",House Bitters,Wine & spirits,200 ml,bottle,9.50,In stock");
    const plan = planSheet([header, ...rows].join("\n"), live, { id: "tico", short: "TI" });
    expect(plan.add.map((p) => p.name)).toEqual(["House Bitters"]);
    expect(plan.change).toEqual([expect.objectContaining({ id: first.id, bigRise: true })]);
    expect(plan.missing.map((p) => p.id)).toEqual([second.id]);

    const r = await applyVendorPlan(sql, "tico", { ...plan, remove: plan.missing }, who);
    expect(r).toEqual({ added: 1, changed: 1, removed: 1, bigRises: 1 });
    const after = await vendorProducts(sql, "tico");
    expect(after.some((p) => p.id === second.id)).toBe(false);
    expect(after.find((p) => p.id === first.id)!.price).toBe(Math.round(first.price * 150) / 100);

    // Kitchens don't see the removed product, and can't order it.
    const service = createMarketService(pgStore(sql), await loadCatalog(sql), mockProcessor);
    const shop = await service.listProducts("saba-rock");
    expect(shop.some((p) => p.id === second.id)).toBe(false);
    expect(shop.some((p) => p.name === "House Bitters")).toBe(true);

    // The order desk sees the big rise.
    expect((await recentBigRises(sql)).map((x) => x.productId)).toEqual([first.id]);

    // One at a time: out of stock, then remove, then the same code added back.
    await changeOne(sql, "tico", first.id, { availability: "out" }, who);
    expect((await vendorProducts(sql, "tico")).find((p) => p.id === first.id)!.availability).toBe("out");
    await removeOne(sql, "tico", first.id, who);
    const back = planSheet(`code,product,price,stock\n${first.sku},${first.name},${first.price},In stock\n`, await vendorProducts(sql, "tico"), { id: "tico", short: "TI" });
    await applyVendorPlan(sql, "tico", back, who);
    expect((await vendorProducts(sql, "tico")).find((p) => p.sku === first.sku)).toBeTruthy();
    const kinds = await sql.query<{ kind: string }>("select kind from product_changes where product_id = $1 order by id", [first.id]);
    expect(kinds.map((k) => k.kind)).toEqual(["changed", "changed", "removed", "back"]);

    // Another vendor's product can't be touched.
    await expect(changeOne(sql, "riteway", first.id, { price: 1 }, who)).rejects.toThrow(/isn't in your list/);
  });
});

describe("adding a product twice (round 5)", () => {
  it("refuses to overwrite a live product with the same name and pack", async () => {
    const { sql } = await freshDb({ seed: true });
    const p = (price: number) => ({ id: "ti-house-bitters-200-ml", vendorId: "tico", sku: "house-bitters-200-ml", name: "House Bitters", category: "wine_spirits" as const, pack: "200 ml", unit: "bottle", price, catchWeight: false, heavy: false, availability: "in" as const });
    await applyVendorPlan(sql, "tico", { add: [p(9.5)], change: [] }, who);
    await expect(applyVendorPlan(sql, "tico", { add: [p(19)], change: [] }, who)).rejects.toThrow(/already have House Bitters/);
    expect((await vendorProducts(sql, "tico")).find((x) => x.sku === "house-bitters-200-ml")!.price).toBe(9.5);
  });
});
