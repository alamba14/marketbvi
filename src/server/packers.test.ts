import { describe, expect, it } from "vitest";
import type { MarketService } from "@/data/core/service";
import { products } from "@/data/mock/seed";
import { handle } from "./handler";
import type { Ctx } from "./permissions";

const packer: Ctx = { userId: "u1", name: "Pack", memberships: [{ role: "vendor_staff", propertyId: null, vendorId: "riteway" }] };
const office: Ctx = { userId: "u2", name: "Office", memberships: [{ role: "vendor_admin", propertyId: null, vendorId: "riteway" }] };
const svc = { listProducts: async () => products, confirmVendorOrder: async () => "ok" } as unknown as MarketService;
const rw = products.find((p) => p.vendorId === "riteway")!;
const confirm = (change: unknown) => ["riteway", "MB-1-RW", { lines: { l1: { qtyConfirmed: 0, change } } }, {}];

describe("packing staff and prices (founder, 4/12)", () => {
  it("packers can't change a price", async () => {
    await expect(handle(svc, packer, "confirmVendorOrder", confirm({ kind: "price", newPrice: 9 }))).rejects.toThrow("Only the vendor's office");
  });
  it("packers swap only at the catalog price", async () => {
    await expect(handle(svc, packer, "confirmVendorOrder", confirm({ kind: "swap", productId: rw.id, price: rw.price + 1 }))).rejects.toThrow("catalog price");
    await expect(handle(svc, packer, "confirmVendorOrder", confirm({ kind: "swap", productId: rw.id, price: rw.price }))).resolves.toBe("ok");
  });
  it("the vendor's office can", async () => {
    await expect(handle(svc, office, "confirmVendorOrder", confirm({ kind: "price", newPrice: 9 }))).resolves.toBe("ok");
  });
});
