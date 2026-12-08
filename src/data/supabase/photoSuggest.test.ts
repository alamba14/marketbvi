import { afterEach, describe, expect, it, vi } from "vitest";
import { parseCsv, planImport } from "../../domain/catalogImport";
import { answerSuggestion, listSuggestions, suggestPhotos } from "../../server/photoSuggest";
import { loadCatalog } from "./catalog";
import { applyImport } from "./catalogSql";
import { freshDb } from "./testDb";

async function searchAll(sql: Parameters<typeof suggestPhotos>[0]) {
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const r = await suggestPhotos(sql, 40_000, 0);
    total += r.searched;
    if (!r.searched) break;
  }
  return total;
}

const CSV =
  "vendor,category,sku,product,size,unit_price\nTICO,gin,100,Tanqueray London Dry Gin,750 ml,13.93\nTICO,wine,200,Alamos Malbec 2022,750 ml,9.50\nTICO,vodka,300,Absolut Vodka,750 ml,12.00\n";
const IMG = "https://images.openfoodfacts.org/images/products/500/front_en.200.jpg";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

afterEach(() => vi.unstubAllGlobals());

describe("photos by name (8/12)", () => {
  it("suggests only good matches, skips vintages, and shows a photo only after 'right photo'", async () => {
    const { sql } = await freshDb({ seed: true });
    await applyImport(sql, planImport(parseCsv(CSV)));
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (url.includes("search_terms=tanqueray"))
        return new Response(JSON.stringify({ products: [{ code: "5000291020706", brands: "Tanqueray", product_name: "London Dry Gin", quantity: "1.75 L", image_front_small_url: IMG }] }));
      if (url.includes("search_terms=absolut"))
        return new Response(JSON.stringify({ products: [{ code: "9", brands: "Absolut", product_name: "Vodka Citron", quantity: "1 L", image_front_small_url: IMG }] }));
      if (url === IMG) return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
      return new Response(JSON.stringify({ products: [] }));
    });
    expect(await searchAll(sql)).toBeGreaterThanOrEqual(2);
    expect(asked.some((u) => u.includes("alamos"))).toBe(false); // a vintage wine is never searched
    // Tanqueray 1.75 L vs our 750 ml, Absolut Citron 1 L: other sizes, so nothing is suggested.
    const first = await listSuggestions(sql);
    expect(first.open).toEqual([]);

    // Same size this time → suggested, and nothing shows until answered.
    await sql.query("delete from photo_suggestions");
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("search_terms=tanqueray"))
        return new Response(JSON.stringify({ products: [{ code: "5000291020706", brands: "Tanqueray", product_name: "London Dry Gin", quantity: "750 ml", image_front_small_url: IMG }] }));
      if (url === IMG) return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
      return new Response(JSON.stringify({ products: [] }));
    });
    await searchAll(sql);
    const list = await listSuggestions(sql);
    expect(list.open.map((s) => s.name)).toEqual(["Tanqueray London Dry Gin"]);
    const id = list.open[0].productId;
    expect((await loadCatalog(sql)).products.find((p) => p.id === id)!.photo).toBeUndefined();

    expect(await answerSuggestion(sql, id, true, "admin-1")).toEqual({ ok: true });
    expect((await loadCatalog(sql)).products.find((p) => p.id === id)!.photo).toMatch(/^\d+$/);
    expect(await answerSuggestion(sql, id, false, "admin-1")).toEqual({ error: "This suggestion was already answered" });
    expect((await listSuggestions(sql)).counts).toMatchObject({ open: 0, yes: 1 });

    // Searched once: a second run doesn't search these again.
    const again = await suggestPhotos(sql, 40_000, 0);
    expect(again.searched).toBe(0);
  });
});
