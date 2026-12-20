import { describe, expect, it } from "vitest";
import type { MarketService } from "@/data/core/service";
import { properties, vendors } from "@/data/mock/seed";
import type { Vendor } from "@/domain/types";
import { handle } from "./handler";
import type { Ctx } from "./permissions";

const withDetails = vendors.map((v) => ({ ...v, bankName: "FirstBank", accountMasked: "XXXX1123", orderEmail: `orders@${v.id}.vg`, orderCc: [`boss@${v.id}.vg`], customerNumbers: { "saba-rock": `${v.short}-01` } }));
const svc = { listVendors: async () => withDetails, listProperties: async () => properties, listProducts: async () => [] } as unknown as MarketService;
const office: Ctx = { userId: "u1", name: "Anthony", memberships: [{ role: "vendor_admin", propertyId: null, vendorId: "riteway" }] };
const chef: Ctx = { userId: "u2", name: "Marco", memberships: [{ role: "chef", propertyId: "saba-rock", vendorId: null }] };

describe("a vendor never sees another vendor's private details (rule 6)", () => {
  it("its own row in full; others without bank, order emails or customer numbers", async () => {
    const got = (await handle(svc, office, "listVendors", [])) as Vendor[];
    const own = got.find((v) => v.id === "riteway")!;
    expect(own.orderEmail).toBe("orders@riteway.vg");
    expect(own.customerNumbers).toEqual({ "saba-rock": `${own.short}-01` });
    const other = got.find((v) => v.id !== "riteway")!;
    expect(other.name).toBeTruthy();
    expect(other.deliveryDays.length).toBeGreaterThan(0);
    expect([other.bankName, other.accountMasked, other.orderEmail, other.orderCc, other.customerNumbers]).toEqual(["", "", undefined, undefined, undefined]);
  });

  it("kitchens still get each vendor's customer number for their PO", async () => {
    const got = (await handle(svc, chef, "listVendors", [])) as Vendor[];
    expect(got.every((v) => v.customerNumbers?.["saba-rock"])).toBe(true);
  });
});

describe("a first sign-off waiting for the vendor's second person stays the vendor's (Sea World, 20/12)", () => {
  const vo = { id: "MB-1-RW", vendorId: "riteway", propertyId: "saba-rock", lines: [], confirmDraft: { by: "Tony", at: "2026-12-21T15:00:00Z", input: { lines: {}, boxesPacked: 2, heavyBoxesPacked: 0, newDayOffer: null, vendorNote: "" } } };
  const cached = { order: { id: "MB-1", propertyId: "saba-rock" }, vendorOrders: [vo] };
  const svc2 = { getOrder: async () => cached, getVendorOrder: async () => vo } as unknown as MarketService;

  it("the kitchen gets the order without it (and the cached snapshot is left untouched)", async () => {
    const got = (await handle(svc2, chef, "getOrder", ["saba-rock", "MB-1"])) as typeof cached;
    expect(got.vendorOrders[0]).not.toHaveProperty("confirmDraft");
    expect(got.vendorOrders[0].id).toBe("MB-1-RW");
    expect(cached.vendorOrders[0].confirmDraft?.by).toBe("Tony");
  });

  it("the vendor's people see it, to approve it", async () => {
    const got = (await handle(svc2, office, "getVendorOrder", ["riteway", "MB-1-RW"])) as typeof vo;
    expect(got.confirmDraft?.by).toBe("Tony");
  });
});
