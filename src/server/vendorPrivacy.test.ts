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
