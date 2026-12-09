import { describe, expect, it } from "vitest";
import { categoryFor, mapRow, parseCsv, planImport, vendorFor } from "./catalogImport";

const head = "id,vendor,vendor_type,category,sku,product,size,pack_qty,unit_price,case_price,price_type,source,captured,notes";

describe("vendor catalog import", () => {
  it("reads the sheet, quotes and all", () => {
    const rows = parseCsv(`${head}\n1,RiteWay,Market,Produce,RW123,"Limes, Persian",per lb,,3.29,,per lb,riteway.vg,2026-10-29,\n2,Caribbean Cellars,Beverage,Wine,CC9,"Whispering Angel ""Rosé""",750 ml,12,29.50,330.00,unit,PDF,2025-03,"unit x pack != case"\n`);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ vendor: "RiteWay", product: "Limes, Persian", unit_price: "3.29" });
    expect(rows[1].product).toBe('Whispering Angel "Rosé"');
  });

  it("per-lb items are sold by weight; bottles by the bottle; case-only lines by the case", () => {
    const lb = mapRow({ vendor: "RiteWay", category: "Seafood", sku: "SAL1", product: "Atlantic salmon fillet", size: "per lb", unit_price: "13.99", price_type: "per lb" });
    expect(lb.ok && lb.product).toMatchObject({ id: "rw-sal1", vendorId: "riteway", category: "seafood", unit: "lb", pack: "per lb", price: 13.99, catchWeight: true });
    const wine = mapRow({ vendor: "Caribbean Cellars", category: "Wine", sku: "CC9", product: "Whispering Angel", size: "750 ml", pack_qty: "12", unit_price: "$29.50", case_price: "330" });
    expect(wine.ok && wine.product).toMatchObject({ unit: "bottle", pack: "750 ml", price: 29.5, category: "wine_spirits" });
    const caseOnly = mapRow({ vendor: "TICO", category: "Beer", sku: "CARIB24", product: "Carib lager", size: "12 oz", pack_qty: "24", case_price: "38.00" });
    expect(caseOnly.ok && caseOnly.product).toMatchObject({ unit: "case", pack: "Case of 24 × 12 oz", price: 38, heavy: true, category: "beverage" });
  });

  it("beer and water by the case when there's a case price; the sheet's case-unit rows as cases", () => {
    const beer = mapRow({ vendor: "Caribbean Cellars", category: "Beer", sku: "105550", product: "Amstel Light Bottles", size: "12oz", pack_qty: "24", unit_price: "1.73", case_price: "41.59" });
    expect(beer.ok && beer.product).toMatchObject({ unit: "case", price: 41.59, pack: "Case of 24 × 12oz", heavy: true });
    const rw = mapRow({ vendor: "RiteWay", category: "Produce", sku: "R9", product: "Limes", size: "40 lb case", unit_price: "58", price_type: "Online retail (case price; unit = case/pack)" });
    expect(rw.ok && rw.product).toMatchObject({ unit: "case", price: 58, pack: "Case, 40 lb case", heavy: true });
  });

  it("never guesses: unknown vendors and missing prices are reported, not loaded", () => {
    expect(mapRow({ vendor: "Good Moon Farm", product: "Kale", unit_price: "5" })).toEqual({ ok: false, reason: "Unknown vendor “Good Moon Farm”" });
    expect(mapRow({ vendor: "Supa Valu", category: "Dairy", product: "Cream cheese", unit_price: "" })).toEqual({ ok: false, reason: "No price" });
  });

  it("maps the sheet's categories onto the app's nine", () => {
    expect(categoryFor({ vendor: "x", product: "Frozen shrimp", category: "Frozen seafood" })).toBe("frozen");
    expect(categoryFor({ vendor: "x", product: "Parma prosciutto leg", category: "Meat, Seafood & Cheese" })).toBe("meat");
    expect(categoryFor({ vendor: "x", product: "Bottarga", category: "Meat, Seafood & Cheese" })).toBe("seafood");
    expect(categoryFor({ vendor: "Mangia", vendor_type: "Italian food & wine importer", product: "Rega Tomato Passata", category: "Pasta & Sauces" })).toBe("dry");
    expect(categoryFor({ vendor: "x", product: "Fonseca 20 Yr Tawny Port", category: "Port & Sherry" })).toBe("wine_spirits");
    expect(categoryFor({ vendor: "x", product: "White Claw Variety Pack", category: "Seltzer & Cider" })).toBe("beverage");
    expect(categoryFor({ vendor: "x", product: "Parma prosciutto leg", category: "" })).toBe("meat");
    expect(categoryFor({ vendor: "x", product: "Lavazza beans", category: "Coffee, Tea & Breakfast" })).toBe("dry");
    expect(categoryFor({ vendor: "x", product: "De Cecco spaghetti", category: "Pasta & Sauces" })).toBe("dry");
  });

  it("plans the whole file: counts per vendor, flagged notes kept, duplicate SKUs made unique", () => {
    const plan = planImport([
      { vendor: "Mangia", category: "Pasta & Sauces", sku: "P1", product: "Spaghetti", size: "5 kg", unit_price: "24" },
      { vendor: "Mangia", category: "Pasta & Sauces", sku: "P1", product: "Spaghetti no. 5", size: "5 kg", unit_price: "25" },
      { vendor: "Mangia", category: "Spreads", product: "Nutella mini portions", size: "120 x 15 g", unit_price: "0.50", notes: "Price likely per portion - confirm" },
      { vendor: "Mr Fish", product: "Wahoo", unit_price: "" },
    ]);
    expect(plan.byVendor).toEqual({ mangia: 3 });
    expect(new Set(plan.products.map((p) => p.sku)).size).toBe(3);
    expect(plan.flagged).toEqual([{ id: expect.stringMatching(/^mg-/), name: "Nutella mini portions", note: "Price likely per portion - confirm" }]);
    expect(plan.skipped).toEqual([{ row: 5, vendor: "Mr Fish", product: "Wahoo", reason: "No price" }]);
    expect(plan.vendors.map((v) => v.id)).toEqual(["mangia"]);
  });
});

describe("supplies category (7/12)", () => {
  it("kitchen equipment, disposables and supplies go to Supplies", () => {
    for (const category of ["supplies", "Kitchen Equipment", "Disposables", "Restaurant Supplies"])
      expect(categoryFor({ vendor: "Gourmet Foods", product: "Airpot Jug 2.5L", category })).toBe("supplies");
  });
});

describe("more vendors (8/12)", () => {
  it("knows K-Marks and RTW (RiteWay)", () => {
    expect(vendorFor("K-Marks")?.id).toBe("k-marks");
    expect(vendorFor("RTW")?.id).toBe("riteway");
    const r = mapRow({ vendor: "K-Marks", category: "meat", sku: "0408150", product: "Pork Loin Bnl Whole", size: "per lb", unit_price: "3.65", price_type: "per lb" });
    expect(r.ok && r.product).toMatchObject({ id: "km-0408150", unit: "lb", price: 3.65, catchWeight: true });
  });
});
