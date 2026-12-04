import { describe, expect, it } from "vitest";
import { searchMatches } from "./search";
import type { Product } from "./types";

const p = (name: string, category: Product["category"]) => ({ name, category, sku: "X1" }) as Product;

describe("shop search", () => {
  it("forgives typos and plurals", () => {
    expect(searchMatches(p("Roma tomatoes", "produce"), "RiteWay", "tomatos")).toBe(true);
    expect(searchMatches(p("Roma tomatoes", "produce"), "RiteWay", "tomato")).toBe(true);
    expect(searchMatches(p("Mahi mahi fillet", "seafood"), "RiteWay", "mahi filet")).toBe(true);
  });
  it("knows kitchen words and categories", () => {
    expect(searchMatches(p("Mahi mahi fillet", "seafood"), "RiteWay", "fish")).toBe(true);
    expect(searchMatches(p("Limes", "produce"), "RiteWay", "veg")).toBe(true);
  });
  it("still narrows", () => {
    expect(searchMatches(p("Limes", "produce"), "RiteWay", "beef")).toBe(false);
  });
});
