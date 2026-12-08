import { describe, expect, it } from "vitest";
import { bestMatch, matchScore, sameSize, searchTerms, toHits, worthSearching, type OffHit } from "./photoMatch";

const img = "https://images.openfoodfacts.org/images/products/1/front_en.200.jpg";
const hit = (h: Partial<OffHit>): OffHit => ({ code: "1", image_front_small_url: img, ...h });

describe("photos by name", () => {
  it("compares sizes across units", () => {
    expect(sameSize("750 ml", "75 cl")).toBe(true);
    expect(sameSize("750 ml", "70cl")).toBe(true); // same label in Europe and the US
    expect(sameSize("Case of 24 × 330 ml", "330ml")).toBe(true);
    expect(sameSize("750 ml", "1 L")).toBe(false);
    expect(sameSize("12 oz", "355 ml")).toBe(true);
    expect(sameSize(undefined, "70cl")).toBeNull();
  });

  it("suggests only when brand, name and size agree", () => {
    const ours = { name: "Tanqueray London Dry Gin", pack: "750 ml" };
    expect(matchScore(ours, hit({ brands: "Tanqueray", product_name: "London Dry Gin", quantity: "75 cl" }))).toBeGreaterThan(0.9);
    expect(matchScore(ours, hit({ brands: "Gordon's", product_name: "London Dry Gin", quantity: "75 cl" }))).toBe(0); // another brand
    expect(matchScore(ours, hit({ brands: "Tanqueray", product_name: "London Dry Gin", quantity: "1 L" }))).toBe(0); // another size
    expect(matchScore({ name: "Guinness Draught Bottles", pack: "Case of 24 × 330 ml" }, hit({ brands: "Guinness", product_name: "GUINNESS 0.0- DRAUGHT" }))).toBe(0); // alcohol-free version
    expect(matchScore({ name: "Fever Tree Lite Tonic", pack: "Case of 24 × 200 ml" }, hit({ brands: "Fever-Tree", product_name: "Light Tonic Water", quantity: "200 ml" }))).toBe(0); // "lite" ≠ "light" wording: refused, safe side
    expect(matchScore({ name: "Absolut Vodka", pack: "750 ml" }, hit({ brands: "Absolut", product_name: "Vodka Citron", quantity: "70 cl" }))).toBe(0); // a flavour
    expect(matchScore(ours, hit({ brands: "Tanqueray", product_name: "London Dry Gin", quantity: "75 cl", image_front_small_url: "https://example.com/x.jpg" }))).toBe(0);
  });

  it("picks the best hit above the bar, or none", () => {
    const ours = { name: "Heineken Lager Beer", pack: "Case of 24 × 330 ml" };
    const good = hit({ code: "8712000900045", brands: "Heineken", product_name: "Heineken Lager Beer", quantity: "330 ml" });
    const weak = hit({ code: "2", brands: "Heineken", product_name: "Heineken 0.0 Alcohol Free Lager Radler Lemon", quantity: "330 ml" });
    expect(bestMatch(ours, [weak, good])?.hit.code).toBe("8712000900045");
    expect(bestMatch({ name: "Heineken Lager Beer" }, [hit({ brands: "Amstel", product_name: "Lager", quantity: "330 ml" })])).toBeNull();
  });

  it("reads both searches' answers, with brands as a list or text", () => {
    expect(toHits({ hits: [{ code: "1", product_name: "Gin", brands: ["Tanqueray", "Diageo"], quantity: "70 cl" }] })[0]).toEqual({ code: "1", product_name: "Gin", brands: "Tanqueray, Diageo", quantity: "70 cl", image_front_small_url: undefined });
    expect(toHits({ products: [{ code: "2", brands: "Absolut" }, { product_name: "no code" }] }).map((h) => h.code)).toEqual(["2"]);
    expect(matchScore({ name: "Tanqueray London Dry Gin", pack: "750 ml" }, { code: "1", brands: "Tanqueray", product_name: "London Dry Gin", quantity: "70 cl" })).toBeGreaterThan(0.9); // photo looked up by code later
  });

  it("searches by name without vintages and sizes, and skips what won't match", () => {
    expect(searchTerms("Absolut Vodka 750 ml")).toBe("absolut vodka");
    expect(worthSearching({ name: "Alamos Malbec 2022", vendorId: "tico", category: "wine_spirits" })).toBe(false);
    expect(worthSearching({ name: "Muffin Apple Cinnamo", vendorId: "k-marks", category: "bakery" })).toBe(false);
    expect(worthSearching({ name: "Absolut Vodka", vendorId: "tico", category: "wine_spirits" })).toBe(true);
    expect(worthSearching({ name: "Limes", vendorId: "riteway", category: "produce" })).toBe(false);
  });
});
