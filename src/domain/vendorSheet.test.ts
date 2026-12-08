import { describe, expect, it } from "vitest";
import type { Product } from "./types";
import { checkFields, planSheet, toSheet } from "./vendorSheet";

const P = (sku: string, name: string, price: number, over: Partial<Product> = {}): Product => ({
  id: `ti-${sku}`, vendorId: "tico", sku, name, category: "wine_spirits", pack: "750 ml", unit: "bottle", price, catchWeight: false, heavy: false, availability: "in", ...over,
});
const live = [P("100", "Tanqueray London Dry Gin", 13.93), P("200", "Absolut Vodka", 12), P("300", "Guinness Stout", 39.99, { category: "beverage", unit: "case", pack: "Case of 24 × 330 ml" })];
const tico = { id: "tico", short: "TI" };

describe("vendor products sheet (8/12)", () => {
  it("downloads and uploads unchanged: nothing to do", () => {
    const plan = planSheet(toSheet(live), live, tico);
    expect(plan).toMatchObject({ add: [], change: [], missing: [], problems: [], unchanged: 3 });
  });

  it("finds new rows, price and stock changes, flags big rises, and lists products left off", () => {
    const csv = [
      "code,product,category,pack,unit,price,stock",
      "100,Tanqueray London Dry Gin,Wine & spirits,750 ml,bottle,$17.50,In stock", // +26%
      "300,Guinness Stout,Drinks,Case of 24 × 330 ml,case,39.99,Out",
      ",Hendrick's Gin,Wine & spirits,750 ml,,34.00,", // new, no code
    ].join("\n");
    const plan = planSheet(csv, live, tico);
    expect(plan.change.map((c) => [c.id, c.after.price, c.after.availability, c.bigRise])).toEqual([
      ["ti-100", 17.5, "in", true],
      ["ti-300", 39.99, "out", false],
    ]);
    expect(plan.add).toEqual([expect.objectContaining({ id: "ti-hendricks-gin-750-ml", sku: "hendricks-gin-750-ml", unit: "bottle", price: 34, availability: "in" })]);
    expect(plan.missing.map((p) => p.sku)).toEqual(["200"]);
  });

  it("lists problem rows and never removes a product because its row had a problem", () => {
    const csv = "code,product,price,stock\n100,Tanqueray London Dry Gin,,In stock\n200,Absolut Vodka,12,maybe\n300,Guinness Stout,39.99,in\n300,Guinness Stout,41,in\n";
    const plan = planSheet(csv, live, tico);
    expect(plan.problems.map((p) => p.row)).toEqual([2, 3, 5]);
    expect(plan.missing).toEqual([]);
    expect(plan.unchanged).toBe(1);
  });

  it("refuses a sheet that isn't the products sheet, and checks single edits", () => {
    expect(() => planSheet("name,amount\nx,1\n", live, tico)).toThrow(/Download your list/);
    expect(checkFields({ price: 0 })).toMatch(/price/);
    expect(checkFields({ name: " " })).toMatch(/name/);
    expect(checkFields({ name: "Limes", price: 58, unit: "case" })).toBeNull();
  });
});
