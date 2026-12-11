import { describe, expect, it } from "vitest";
import { deliveryDayOptions, earliestDeliveryDate, holidayOn, orderCutoff, planOrder, vendorConfirmBy, vendorCutoff, vendorDelivers } from "./planner";
import { orderDay } from "./dates";
import { checkOrderRule } from "./setup";
import { properties, products, vendors } from "../data/mock/seed";
import type { Vendor } from "./types";

// One standard day for every vendor (founder, 11/12): order by 10 am the weekday before, vendors confirm by 1 pm,
// chefs answer by 3 pm; vendors that take late additions until 2 pm. Tortola is UTC−4: 10:00 local = 14:00 UTC.
const base = vendors.find((v) => v.id === "riteway")!; // seed vendor: Speedy's + barge, Mon–Sat
const kmarks: Vendor = { ...base, name: "K-Marks", deliveryDays: [1, 2, 3, 4, 5] };
const supaValu: Vendor = { ...base, name: "Supa Valu", closedOnHolidays: true };
const gourmet: Vendor = { ...base, id: "gourmet-x", name: "Gourmet Foods", lateOrders: true };
const property = properties.find((p) => p.id === "saba-rock")!;
const item = products.find((p) => p.vendorId === "riteway")!;
const lines = [{ productId: item.id, qty: 2 }];

describe("the standard ordering day", () => {
  it("orders happen on the weekday before; Saturday and Monday are both ordered on Friday", () => {
    expect(orderDay("2026-12-15")).toBe("2026-12-14"); // Tuesday ← Monday
    expect(orderDay("2026-12-19")).toBe("2026-12-18"); // Saturday ← Friday
    expect(orderDay("2026-12-21")).toBe("2026-12-18"); // Monday ← Friday
  });

  it("closes at 10 am, 2 pm for vendors that take late additions", () => {
    expect(orderCutoff("2026-12-15").toISOString()).toBe("2026-12-14T14:00:00.000Z");
    expect(vendorCutoff(kmarks, "2026-12-15").toISOString()).toBe("2026-12-14T14:00:00.000Z");
    expect(vendorCutoff(gourmet, "2026-12-15").toISOString()).toBe("2026-12-14T18:00:00.000Z");
  });

  it("vendors confirm by 1 pm; a late addition by 2:30 pm", () => {
    expect(vendorConfirmBy("2026-12-15").toISOString()).toBe("2026-12-14T17:00:00.000Z");
    expect(vendorConfirmBy("2026-12-15", undefined, new Date("2026-12-14T13:59:00Z")).toISOString()).toBe("2026-12-14T17:00:00.000Z");
    expect(vendorConfirmBy("2026-12-15", undefined, new Date("2026-12-14T15:00:00Z")).toISOString()).toBe("2026-12-14T18:30:00.000Z");
  });

  it("after 10 am the next day stays offered only for late additions, and isn't the default", () => {
    const at11 = new Date("2026-12-14T15:00:00Z"); // Monday 11 am
    expect(earliestDeliveryDate(at11)).toBe("2026-12-16");
    expect(deliveryDayOptions(at11)[0]).toBe("2026-12-15");
    expect(deliveryDayOptions(new Date("2026-12-14T18:30:00Z"))[0]).toBe("2026-12-16"); // after 2 pm: gone
  });

  it("a vendor whose orders have closed is excluded with a note — never moved silently", () => {
    const at11 = new Date("2026-12-14T15:00:00Z");
    const plan = planOrder({ property, vendors: [kmarks, gourmet], products: [...products, { ...item, id: "g1", vendorId: "gourmet-x" }], lines: [...lines, { productId: "g1", qty: 1 }], requestedDate: "2026-12-15", now: at11 });
    const k = plan.shipments.find((s) => s.vendorId === kmarks.id)!;
    expect(k).toMatchObject({ excluded: true, tooLate: true, deliveryDate: "2026-12-15" });
    expect(k.note).toBe("Too late for Tuesday: K-Marks's orders closed at 10 am. Remove its items or pick another day.");
    expect(plan.shipments.find((s) => s.vendorId === "gourmet-x")).toMatchObject({ excluded: false, deliveryDate: "2026-12-15" });
    // Before 10 am both go; without `now` (re-planning a placed order) the deadline doesn't apply.
    expect(planOrder({ property, vendors: [kmarks], products, lines, requestedDate: "2026-12-15", now: new Date("2026-12-14T13:30:00Z") }).shipments[0].excluded).toBe(false);
    expect(planOrder({ property, vendors: [kmarks], products, lines, requestedDate: "2026-12-15" }).shipments[0].excluded).toBe(false);
  });

  it("holidays: a vendor closed on them moves to its next open day, and says why", () => {
    expect(holidayOn("2026-12-25")).toBe("Christmas Day");
    expect(vendorDelivers(supaValu, "2026-12-25")).toBe(false);
    expect(vendorDelivers(kmarks, "2026-12-25")).toBe(true);
    const plan = planOrder({ property, vendors: [supaValu], products, lines, requestedDate: "2026-12-25", now: new Date("2026-12-21T12:00:00Z") });
    expect(plan.shipments[0].deliveryDate).toBe("2026-12-26");
    expect(plan.shipments[0].note).toBe("Supa Valu is closed for Christmas Day — arrives Saturday 26/12.");
  });

  it("setup checks the order email in plain words", () => {
    const ok = { lateOrders: true, closedOnHolidays: false, orderEmail: " Orders@Vendor.com ", orderCc: ["a@b.com", " ", "orders@vendor.com"] };
    expect(checkOrderRule(ok)).toEqual({ ...ok, orderEmail: "orders@vendor.com", orderCc: ["a@b.com"] });
    expect(() => checkOrderRule({ ...ok, orderEmail: "nope" })).toThrow(/order email/);
    expect(() => checkOrderRule({ ...ok, orderCc: ["nope"] })).toThrow(/nope/);
  });
});
