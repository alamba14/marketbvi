import { describe, expect, it } from "vitest";
import { paySettings } from "./settings";
import { checkProperty, checkVendor, type PropertySetup, type VendorSetup, vendorChecklist } from "./setup";

// Trial (founder 15/12): bank details on hold. Kitchens pay vendors as always; the app keeps the records.
describe("bank details on hold for the trial", () => {
  const vendor: VendorSetup = { name: "Sea World (Mr Fish)", short: "MF", dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "284 542 9196", bankName: "", accountLast4: "", lateOrders: false, closedOnHolidays: false, orderEmail: "jr.nobles@seaworldpr.com", orderCc: [], ownDeliveryEta: "" };
  const kitchen: PropertySetup = { name: "Ikigai", kind: "restaurant", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [], payDayOfMonth: 5, approver: "Manager", backupApprover: "", bank: "", phone: "", status: "active" };

  it("is the trial setting", () => expect(paySettings.bankDetailsRequired).toBe(false));

  it("saves a vendor and an active kitchen with no bank", () => {
    expect(checkVendor(vendor).bankName).toBe("");
    expect(checkProperty(kitchen).status).toBe("active");
  });

  it("still refuses a wrong last 4 when one is typed", () => {
    expect(() => checkVendor({ ...vendor, accountLast4: "12" })).toThrow("last 4 digits");
  });

  it("the checklist doesn't ask for a bank", () => {
    const c = vendorChecklist(vendor, { products: 87, office: 1 });
    expect(c.items.map((i) => i.label).some((l) => l.includes("Bank"))).toBe(false);
    expect(c.ready).toBe(true);
  });
});
