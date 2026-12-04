import { describe, expect, it } from "vitest";
import { checkProperty, checkVendor, idFor, type PropertySetup, type VendorSetup } from "./setup";

const kitchen: PropertySetup = { name: " Bitter End ", kind: "hotel", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [3, 3, 1], payDayOfMonth: 5, approver: "GM Sam", backupApprover: "", bank: "FirstBank", phone: "340 1234", status: "active" };
const vendor: VendorSetup = { name: "Island Fish Co.", short: "ifc", dropPoints: ["speedys_road_town"], deliveryDays: [1, 3, 5], minimumOrder: 150, phone: "", bankName: "CIBC", accountLast4: "1234" };

describe("setting up kitchens and vendors", () => {
  it("makes stable ids from names", () => {
    expect(idFor("Saba Rock")).toBe("saba-rock");
    expect(idFor("Mangia & Co.")).toBe("mangia-and-co");
  });
  it("cleans a kitchen", () => {
    expect(checkProperty(kitchen)).toMatchObject({ id: "bitter-end", name: "Bitter End", bargeDays: [1, 3], phone: "+12843401234" });
  });
  it("won't make a kitchen active without an approver, or a pay day past the 28th", () => {
    expect(() => checkProperty({ ...kitchen, approver: " " })).toThrow("approver");
    expect(checkProperty({ ...kitchen, approver: "", status: "pending" }).status).toBe("pending");
    expect(() => checkProperty({ ...kitchen, payDayOfMonth: 31 })).toThrow("1 to 28");
  });
  it("cleans a vendor and refuses full account numbers", () => {
    expect(checkVendor(vendor)).toMatchObject({ id: "island-fish-co", short: "IFC", deliveryDays: [1, 3, 5] });
    expect(() => checkVendor({ ...vendor, accountLast4: "001234567" })).toThrow("never the full number");
    expect(() => checkVendor({ ...vendor, deliveryDays: [] })).toThrow("delivery day");
    expect(() => checkVendor({ ...vendor, short: "TOOLONG" })).toThrow("short code");
  });
});
