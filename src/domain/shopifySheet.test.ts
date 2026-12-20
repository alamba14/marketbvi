import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readXlsx, toCsv } from "@/lib/xlsx";
import { parseCsvTable } from "./catalogImport";
import type { Product } from "./types";
import { shopifyCategory, splitTitle } from "./shopifySheet";
import { planSheet, uploadCsv } from "./vendorSheet";

const vendor = { id: "mangia", short: "MG" };
const fixture = () => {
  const b = readFileSync(new URL("../lib/__fixtures__/shopify-sample.xlsx", import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const live = (p: Partial<Product>): Product => ({
  id: `mg-${p.sku}`, vendorId: "mangia", sku: "x", name: "", pack: "", category: "dry", unit: "each", price: 1,
  availability: "in", catchWeight: false, heavy: false, ...p,
});

describe("Shopify product export (Mangia, 18/12)", () => {
  it("reads an Excel file with no library: shared strings, numbers, blanks, booleans", async () => {
    const rows = await readXlsx(fixture());
    expect(rows[0].slice(0, 2)).toEqual(["Handle", "Title"]);
    expect(rows[1][1]).toBe("Taralli Crackers - 500g");
    expect(rows[1][2]).toBe('<p>Crunchy, "real" & good</p>');
    expect(rows[3][13]).toBe("12.99");
    expect(rows[1][6]).toBe("TRUE");
    expect(rows[2][1] ?? "").toBe(""); // the extra-picture row
  });

  it("turns the export into products: handle as code, size into pack, image rows and drafts left out", async () => {
    const plan = planSheet(uploadCsv(await readXlsx(fixture())), [], vendor);
    expect(plan.shopify).toBe(true);
    expect(plan.notActive).toBe(1);
    const got = plan.add.map((p) => [p.sku, p.name, p.pack, p.category, p.price, p.availability]);
    expect(got).toEqual([
      ["taralli", "Taralli Crackers", "500g", "dry", 7.5, "in"],
      ["pinot", "Pinot Grigio IGT", "Each", "wine_spirits", 12.99, "out"], // tracked, 0 left
      ["olive-oil/1L", "Olive Oil", "1L", "dry", 18, "in"],
      ["olive-oil/5L", "Olive Oil", "5L", "dry", 70, "in"], // a variant row takes the product's title
    ]);
    expect(plan.problems).toEqual([{ row: 8, text: "Branded Napkins: no price ($0) in Shopify. Add the price and it comes in with the next update" }]);
  });

  it("the same export as CSV works too, and only the columns we read are sent", async () => {
    const csv = toCsv(await readXlsx(fixture()));
    const sent = uploadCsv(parseCsvTable(csv));
    expect(sent.split("\n")[0]).not.toContain("body (html)");
    expect(sent.split("\n")[0]).toContain("variant price");
    expect(planSheet(sent, [], vendor).add).toHaveLength(4);
  });

  it("matches products already here by name and size, keeping their code, type and wording", async () => {
    const here = [
      live({ sku: "taralli-500-g", name: "Taralli crackers", pack: "500 g", category: "bakery", price: 7 }),
      live({ sku: "pinot-grigio-750", name: "Pinot Grigio IGT", pack: "750ml", category: "wine_spirits", unit: "bottle", price: 12.99 }),
    ];
    const plan = planSheet(uploadCsv(await readXlsx(fixture())), here, vendor);
    const t = plan.change.find((c) => c.id === "mg-taralli-500-g");
    expect(t?.after).toMatchObject({ name: "Taralli crackers", pack: "500 g", category: "bakery", price: 7.5 });
    // Same name, no size in Shopify, the only one by that name: the same product (now out of stock).
    expect(plan.change.find((c) => c.id === "mg-pinot-grigio-750")?.after).toMatchObject({ pack: "750ml", availability: "out" });
    expect(plan.add.map((p) => p.sku)).toEqual(["olive-oil/1L", "olive-oil/5L"]);
    expect(plan.missing).toEqual([]);
  });

  it("splits sizes off titles and maps Shopify categories", () => {
    expect(splitTitle("Nonno Nanni Tub Cream Cheese- 1kg")).toEqual({ name: "Nonno Nanni Tub Cream Cheese", pack: "1kg" });
    expect(splitTitle("Box Wine Red 3L")).toEqual({ name: "Box Wine Red", pack: "3L" });
    expect(splitTitle("Beef Ragu - Dispensa Toscana")).toEqual({ name: "Beef Ragu - Dispensa Toscana", pack: "" });
    expect(splitTitle("Wine glass box of 12")).toEqual({ name: "Wine glass box of 12", pack: "" });
    const f = "Food, Beverages & Tobacco > Food Items > ";
    expect(shopifyCategory(f + "Meat, Seafood & Eggs > Seafood > Canned Seafood")).toBe("seafood");
    expect(shopifyCategory(f + "Meat, Seafood & Eggs > Meat > Lunch & Deli Meats")).toBe("meat");
    expect(shopifyCategory(f + "Fruits & Vegetables > Canned & Jarred Vegetables")).toBe("dry");
    expect(shopifyCategory(f + "Fruits & Vegetables > Fresh & Frozen Vegetables > Mushrooms")).toBe("produce");
    expect(shopifyCategory("Food, Beverages & Tobacco > Beverages > Non-Dairy Milk")).toBe("beverage");
    expect(shopifyCategory("Health & Beauty > Personal Care > Oral Care > Toothpaste")).toBe("supplies");
    expect(shopifyCategory("Uncategorized", "Dogarina Prosecco Spumante")).toBe("wine_spirits");
    expect(shopifyCategory("", "Cling film")).toBeNull();
  });
});

describe("Shopify's CSV export exactly as Shopify writes it (founder 20/12: it has to work)", () => {
  it("descriptions with line breaks, commas and quotes; Windows line endings; the byte-order mark", () => {
    const head = "Handle,Title,Body (HTML),Vendor,Product Category,Type,Tags,Published,Option1 Name,Option1 Value,Variant SKU,Variant Inventory Tracker,Variant Inventory Qty,Variant Inventory Policy,Variant Price,Image Src,Gift Card,Status";
    const rows = [
      `taralli,Taralli Crackers - 500g,"<p>Crunchy, ""real""</p>\r\n<p>From Puglia,\r\nItaly</p>",Mangia,"Food, Beverages & Tobacco > Food Items > Snack Foods",,"snacks, italian",true,Title,Default Title,B,shopify,12,deny,7.50,https://x/1.jpg,false,active`,
      `taralli,,,,,,,,,,,,,,,https://x/2.jpg,,`,
      `pinot-grigio,Pinot Grigio IGT,,Mangia,"Food, Beverages & Tobacco > Beverages > Alcoholic Beverages > Wine",,,true,Title,Default Title,b,shopify,0,deny,12.99,,false,active`,
    ];
    const csv = "\uFEFF" + [head, ...rows].join("\r\n") + "\r\n";
    const sent = uploadCsv(parseCsvTable(csv));
    const plan = planSheet(sent, [], vendor);
    expect(plan.shopify).toBe(true);
    expect(plan.problems).toEqual([]);
    expect(plan.add.map((p) => [p.sku, p.name, p.pack, p.price, p.availability])).toEqual([
      ["taralli", "Taralli Crackers", "500g", 7.5, "in"],
      ["pinot-grigio", "Pinot Grigio IGT", "Each", 12.99, "out"],
    ]);
  });
});
