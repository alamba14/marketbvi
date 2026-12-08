import { describe, expect, it } from "vitest";
import type { Membership } from "./permissions";
import { productAccess } from "./vendorAccess";

const m = (role: Membership["role"], vendorId: string | null = null, propertyId: string | null = null): Membership => ({ role, vendorId, propertyId });

describe("who may change a vendor's products", () => {
  it("own office: all; own packing staff: stock; team: all; others: nothing", () => {
    expect(productAccess({ memberships: [m("vendor_admin", "tico")] }, "tico")).toBe("office");
    expect(productAccess({ memberships: [m("vendor_staff", "tico")] }, "tico")).toBe("stock");
    expect(productAccess({ memberships: [m("vendor_admin", "riteway")] }, "tico")).toBeNull(); // another vendor
    expect(productAccess({ memberships: [m("chef", null, "saba-rock")] }, "tico")).toBeNull(); // a kitchen
    expect(productAccess({ memberships: [m("order_desk")] }, "tico")).toBe("office");
    expect(productAccess({ memberships: [m("driver")] }, "tico")).toBeNull();
    expect(productAccess({ memberships: [m("vendor_admin", "tico")] }, "")).toBeNull();
  });
});
