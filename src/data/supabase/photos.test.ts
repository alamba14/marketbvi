import { afterEach, describe, expect, it, vi } from "vitest";
import { parseCsv, planImport } from "../../domain/catalogImport";
import { findPhotos } from "../../server/photos";
import { loadCatalog } from "./catalog";
import { applyImport } from "./catalogSql";
import { freshDb } from "./testDb";

const CSV = "vendor,category,sku,product,unit_price,barcode\nGourmet Foods,frozen food,8882,Edamame in Pod 14.1oz,5.09,074410942717\nGourmet Foods,pantry,1111,House Spice,4.00,100000040355\nGourmet Foods,pantry,2222,No Photo Jam,3.00,5000000000000\n";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

afterEach(() => vi.unstubAllGlobals());

describe("product photos (7/12)", () => {
  it("imports barcodes, finds photos by exact barcode, keeps a small copy and shows it in the catalog", async () => {
    const { sql } = await freshDb({ seed: true });
    await applyImport(sql, planImport(parseCsv(CSV)));
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (url.includes("/api/v2/product/0074410942717"))
        return new Response(JSON.stringify({ status: 1, product: { image_front_small_url: "https://images.openfoodfacts.org/images/products/x/front_en.3.200.jpg" } }));
      if (url.startsWith("https://images.openfoodfacts.org/")) return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
      return new Response(JSON.stringify({ status: 0 }), { status: 200 });
    });
    const r = await findPhotos(sql);
    expect(r).toEqual({ found: 1, none: 2, left: 0 });
    expect(asked.some((u) => u.includes("100000040355"))).toBe(false); // the shop's own code is never asked
    const cat = await loadCatalog(sql);
    const edamame = cat.products.find((p) => p.id === "gf-8882")!;
    expect(edamame.barcode).toBe("074410942717");
    expect(edamame.photo).toMatch(/^\d+$/);
    expect(cat.products.find((p) => p.id === "gf-2222")!.photo).toBeUndefined();
    // Nothing left to look for: a second run asks nobody.
    asked.length = 0;
    expect(await findPhotos(sql)).toEqual({ found: 0, none: 0, left: 0 });
    expect(asked).toEqual([]);
  });

  it("a failed lookup (no signal, server busy) is tried again next run", async () => {
    const { sql } = await freshDb({ seed: true });
    await applyImport(sql, planImport(parseCsv(CSV)));
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    const r = await findPhotos(sql);
    expect(r.found).toBe(0);
    expect(r.left).toBe(2); // the two real barcodes wait; the shop code is settled as 'none'
  });
});
