import { describe, expect, it } from "vitest";
import { holidayOn, planOrder, vendorCutoff, vendorDelivers } from "./planner";
import { checkOrderRule } from "./setup";
import { properties, products, vendors } from "../data/mock/seed";
import type { Vendor } from "./types";

// Vendors' own rules from their answers (9/12/2026). Tortola is UTC−4: 13:00 local = 17:00 UTC.
const base = vendors.find((v) => v.id === "riteway")!; // seed vendor: Speedy's + barge, Mon–Sat
const with_ = (x: Partial<Vendor>): Vendor => ({ ...base, ...x });
const kmarks = with_({ name: "K-Marks", orderRule: { cutoff: "13:00", daysBefore: 1, orderDays: [1, 2, 3, 4, 5] }, deliveryDays: [1, 2, 3, 4, 5] });
const supaValu = with_({ name: "Supa Valu", orderRule: { cutoff: "11:00", daysBefore: 1, orderDays: [1, 2, 3, 4, 5, 6] }, closedOnHolidays: true });
const tico = with_({ name: "TICO", orderRule: { cutoff: "15:00", daysBefore: 1, orderDays: [0, 1, 2, 3, 4, 5, 6] } });
const frenchDeli = with_({ name: "The French Deli", orderRule: { cutoff: "18:00", daysBefore: 2, orderDays: [1, 2, 3, 4, 5, 6] } });
const gourmet = with_({ name: "Gourmet Foods" }); // same-day orders: no rule

describe("vendor order rules", () => {
  it("kitchens close an hour before the vendor's own deadline", () => {
    // K-Marks: 1 pm the day before → kitchens by 12 pm (16:00 UTC) Monday for Tuesday
    expect(vendorCutoff(kmarks, "2026-12-15").toISOString()).toBe("2026-12-14T16:00:00.000Z");
    // Supa Valu: 11 am → 10 am
    expect(vendorCutoff(supaValu, "2026-12-15").toISOString()).toBe("2026-12-14T14:00:00.000Z");
  });

  it("a vendor that doesn't take orders that day closes on its last order day", () => {
    // K-Marks takes orders Mon–Fri: Monday's delivery closes Friday 12 pm
    expect(vendorCutoff(kmarks, "2026-12-14").toISOString()).toBe("2026-12-11T16:00:00.000Z");
  });

  it("never later than MarketBVI's own 6 pm cutoff", () => {
    // TICO takes orders on Sunday until 3 pm, but Monday closes Saturday 6 pm for us
    expect(vendorCutoff(tico, "2026-12-14").toISOString()).toBe("2026-12-12T22:00:00.000Z");
    // No rule → our cutoff
    expect(vendorCutoff(gourmet, "2026-12-15").toISOString()).toBe("2026-12-14T22:00:00.000Z");
  });

  it("two days' notice counts calendar days", () => {
    // French Deli Friday 18/12 → Wednesday 16/12, 6 pm less an hour = 5 pm (21:00 UTC)
    expect(vendorCutoff(frenchDeli, "2026-12-18").toISOString()).toBe("2026-12-16T21:00:00.000Z");
  });

  it("vendors closed on holidays don't deliver, and holidays aren't order days", () => {
    expect(holidayOn("2026-12-25")).toBe("Christmas Day");
    expect(vendorDelivers(supaValu, "2026-12-25")).toBe(false);
    expect(vendorDelivers(tico, "2026-12-25")).toBe(true);
    // Supa Valu for Tuesday 29/12: Monday 28/12 is Boxing Day → order on Saturday 26/12 by 10 am
    expect(vendorCutoff(supaValu, "2026-12-29").toISOString()).toBe("2026-12-26T14:00:00.000Z");
  });

  it("the planner moves a vendor whose deadline has passed to its next day, and says why", () => {
    const property = properties.find((p) => p.id === "saba-rock")!;
    const rw = products.filter((p) => p.vendorId === "riteway").slice(0, 1);
    const lines = [{ productId: rw[0].id, qty: 2 }];
    // Monday 14/12 at 11:30 am (15:30 UTC): Supa Valu's Tuesday orders closed at 10 am
    const late = planOrder({ property, vendors: [supaValu], products, lines, requestedDate: "2026-12-15", now: new Date("2026-12-14T15:30:00Z") });
    expect(late.shipments[0].deliveryDate).toBe("2026-12-16");
    expect(late.shipments[0].note).toBe("Supa Valu's orders for Tuesday closed Monday 14/12, 10 am — arrives Wednesday 16/12.");
    // At 9:30 am it still makes Tuesday
    const early = planOrder({ property, vendors: [supaValu], products, lines, requestedDate: "2026-12-15", now: new Date("2026-12-14T13:30:00Z") });
    expect(early.shipments[0].deliveryDate).toBe("2026-12-15");
    expect(early.shipments[0].note).toBeNull();
    // Without `now` (re-planning an order already placed) deadlines don't apply
    expect(planOrder({ property, vendors: [supaValu], products, lines, requestedDate: "2026-12-15" }).shipments[0].deliveryDate).toBe("2026-12-15");
  });

  it("Christmas: a holiday-closed vendor moves to its next open day", () => {
    const property = properties.find((p) => p.id === "saba-rock")!;
    const rw = products.filter((p) => p.vendorId === "riteway").slice(0, 1);
    const plan = planOrder({ property, vendors: [supaValu], products, lines: [{ productId: rw[0].id, qty: 1 }], requestedDate: "2026-12-25", now: new Date("2026-12-20T12:00:00Z") });
    expect(plan.shipments[0].deliveryDate).toBe("2026-12-26");
    expect(plan.shipments[0].note).toBe("Supa Valu is closed for Christmas Day — arrives Saturday 26/12.");
  });

  it("setup checks the rule in plain words", () => {
    const ok = { orderCutoff: "13:00", orderDaysBefore: 1, orderDays: [1, 2, 3, 4, 5] as Vendor["deliveryDays"], closedOnHolidays: false, orderEmail: " Orders@Vendor.com ", orderCc: ["a@b.com", " ", "orders@vendor.com"] };
    expect(checkOrderRule(ok)).toEqual({ ...ok, orderEmail: "orders@vendor.com", orderCc: ["a@b.com"] });
    expect(() => checkOrderRule({ ...ok, orderCutoff: "1pm" })).toThrow(/time like 13:00/);
    expect(() => checkOrderRule({ ...ok, orderDays: [] })).toThrow(/days they take orders/);
    expect(() => checkOrderRule({ ...ok, orderCc: ["nope"] })).toThrow(/nope/);
    expect(checkOrderRule({ ...ok, orderCutoff: "" }).orderDays).toEqual([]);
  });
});
