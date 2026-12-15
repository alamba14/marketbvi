import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkProperty, checkVendor, idFor, type PropertySetup, type VendorSetup, vendorChecklist } from "./setup";
import { paySettings } from "./settings";

// These cover banking switched on; the trial keeps bank details on hold (bankLater.test.ts).
beforeAll(() => {
  paySettings.bankDetailsRequired = true;
});
afterAll(() => {
  paySettings.bankDetailsRequired = false;
});


const kitchen: PropertySetup = { name: " Bitter End ", kind: "hotel", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [3, 3, 1], payDayOfMonth: 5, approver: "GM Sam", backupApprover: "", bank: "FirstBank", phone: "340 1234", status: "active" };
const vendor: VendorSetup = { name: "Island Fish Co.", short: "ifc", dropPoints: ["speedys_road_town"], deliveryDays: [1, 3, 5], minimumOrder: 150, phone: "340 5555", bankName: "CIBC", accountLast4: "1234", lateOrders: false, closedOnHolidays: false, orderEmail: "", orderCc: [], ownDeliveryEta: "" };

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
  it("won't save a vendor that can't be paid or called, or deliveries on Sunday", () => {
    expect(() => checkVendor({ ...vendor, bankName: "" })).toThrow("bank");
    expect(() => checkVendor({ ...vendor, accountLast4: "" })).toThrow("last 4");
    expect(() => checkVendor({ ...vendor, phone: "" })).toThrow("phone");
    expect(() => checkVendor({ ...vendor, deliveryDays: [0, 1] })).toThrow("Sunday");
  });
  it("keeps area and delivery point together, needs a bank to go active, no Sunday barge", () => {
    expect(() => checkProperty({ ...kitchen, area: "valley" })).toThrow("Valley");
    expect(() => checkProperty({ ...kitchen, deliveryPoint: "spanish_town_collect" })).toThrow("North Sound");
    expect(() => checkProperty({ ...kitchen, bank: "" })).toThrow("bank");
    expect(() => checkProperty({ ...kitchen, bargeDays: [0] })).toThrow("Sunday");
  });
});

describe("vendor checklist: ready to take orders (6/12)", () => {
  it("lists what's missing and is ready only when everything is there", () => {
    const none = vendorChecklist({ ...vendor, phone: "", bankName: "" }, { products: 0, office: 0 });
    expect(none.ready).toBe(false);
    expect(none.missing).toBe(4); // phone, bank, price list, office
    const all = vendorChecklist(vendor, { products: 12, office: 1 });
    expect(all.ready).toBe(true);
    expect(all.items.map((i) => i.label)).toContain("Price list: 12 products");
  });
});
