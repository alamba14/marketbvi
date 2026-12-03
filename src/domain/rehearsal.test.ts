import { describe, expect, it } from "vitest";
import { products, properties, vendors } from "../data/mock/seed";
import { productsFor, worldMismatch } from "./rehearsal";
import type { Product, Property, Vendor } from "./types";

const testKitchen: Property = { ...properties[0], id: "test-kitchen", name: "Test Kitchen", test: true };
const testVendor: Vendor = { ...vendors[0], id: "test-vendor", name: "Test Vendor", test: true };
const testLimes: Product = { ...products[0], id: "tv-limes", vendorId: "test-vendor" };
const allVendors = [...vendors, testVendor];
const allProducts = [...products, testLimes];

describe("rehearsal kitchen and vendor", () => {
  it("real kitchens never see the test vendor", () => {
    const seen = productsFor(properties[0], allVendors, allProducts);
    expect(seen).not.toContainEqual(testLimes);
    expect(seen.length).toBe(products.length);
  });
  it("the test kitchen sees only the test vendor", () => {
    expect(productsFor(testKitchen, allVendors, allProducts)).toEqual([testLimes]);
  });
  it("orders can't mix the two", () => {
    expect(worldMismatch(testKitchen, vendors[0])).toBe("The test kitchen orders only from the test vendor");
    expect(worldMismatch(properties[0], testVendor)).toBe("Test Vendor isn't available");
    expect(worldMismatch(testKitchen, testVendor)).toBeNull();
  });
});
