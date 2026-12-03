// Rehearsal: a test kitchen and a test vendor live in the real database so the team can run
// every flow for real (alerts, two-step, pay day) without touching real kitchens or vendors.
// Test kitchens buy only from test vendors, real kitchens only from real vendors, and only the
// team and people with a test role ever see the test ones.
import type { Product, Property, Vendor } from "./types";

/** Products a property can buy: from vendors in the same world (test or real). */
export function productsFor(property: Property | undefined, vendors: Vendor[], products: Product[]): Product[] {
  if (!property) return products;
  const ok = new Set(vendors.filter((v) => !!v.test === !!property.test).map((v) => v.id));
  return products.filter((p) => ok.has(p.vendorId));
}

/** Why an order can't mix worlds, or null when it's fine. */
export function worldMismatch(property: Property, vendor: Vendor): string | null {
  if (!!property.test === !!vendor.test) return null;
  return property.test ? "The test kitchen orders only from the test vendor" : `${vendor.name} isn't available`;
}
