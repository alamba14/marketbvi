import { describe, expect, it } from "vitest";
import { deliveryDayOptions, earliestDeliveryDate, orderCutoff, planOrder, vendorConfirmBy } from "./planner";
import { properties, products, vendors } from "../data/mock/seed";

const prop = (id: string) => properties.find((p) => p.id === id)!;
const line = (productId: string, qty: number) => ({ productId, qty });

describe("planner", () => {
  it("before 6 pm you can order for tomorrow; after, the day after", () => {
    // Wed 25/11/2026 17:00 Tortola = 21:00 UTC
    expect(earliestDeliveryDate(new Date("2026-11-25T21:00:00Z"))).toBe("2026-11-26");
    // Wed 25/11/2026 19:00 Tortola = 23:00 UTC
    expect(earliestDeliveryDate(new Date("2026-11-25T23:00:00Z"))).toBe("2026-11-27");
  });

  it("never offers Sunday; Monday orders close at 6 pm Saturday", () => {
    // Saturday 28/11 17:00 Tortola (21:00 UTC) → Monday still open
    expect(deliveryDayOptions(new Date("2026-11-28T21:00:00Z"))[0]).toBe("2026-11-30");
    // Saturday 28/11 19:47 Tortola → Monday closed, next is Tuesday
    const days = deliveryDayOptions(new Date("2026-11-28T23:47:00Z"));
    expect(days[0]).toBe("2026-12-01");
    expect(days).not.toContain("2026-11-29");
    // Sunday any time → Tuesday
    expect(earliestDeliveryDate(new Date("2026-11-29T15:00:00Z"))).toBe("2026-12-01");
  });

  it("Monday's cutoff, vendor confirmation and answers are on Saturday", () => {
    expect(orderCutoff("2026-11-30").toISOString()).toBe("2026-11-28T22:00:00.000Z"); // Sat 6 pm
    expect(vendorConfirmBy("2026-11-30").toISOString()).toBe("2026-11-29T00:00:00.000Z"); // Sat 8 pm
    expect(vendorConfirmBy("2026-12-01").toISOString()).toBe("2026-12-01T00:00:00.000Z"); // Mon 8 pm for Tue
  });

  it("small order on a barge day still goes on Speedy's to Gun Creek", () => {
    const plan = planOrder({ property: prop("saba-rock"), vendors, products, lines: [line("rw-limes", 1)], requestedDate: "2026-12-01" });
    expect(plan.useBarge).toBe(false);
    expect(plan.shipments[0].route).toBe("speedys_gun_creek");
    expect(plan.shipments[0].eta).toBe("11:45");
  });

  it("big order on a barge day puts barge-capable vendors on the barge", () => {
    // Saba Rock barge Tue/Thu/Sat; Tuesday 01/12
    const plan = planOrder({
      property: prop("saba-rock"), vendors, products, requestedDate: "2026-12-01",
      lines: [line("rw-limes", 10), line("gf-mahi-frozen", 10), line("fd-croissant", 20)],
    });
    expect(plan.useBarge).toBe(true);
    const rw = plan.shipments.find((s) => s.vendorId === "riteway")!;
    const fd = plan.shipments.find((s) => s.vendorId === "french-deli")!;
    expect(rw.route).toBe("barge");
    expect(fd.route).toBe("speedys_gun_creek"); // French Deli is Speedy's only
  });

  it("vendor that doesn't deliver that day moves to its next day, with a note", () => {
    // Steakation delivers Tue/Thu/Sat; ask for Monday 30/11
    const plan = planOrder({ property: prop("leverick-bay"), vendors, products, lines: [line("st-ribeye", 5)], requestedDate: "2026-11-30" });
    expect(plan.shipments[0].deliveryDate).toBe("2026-12-01");
    expect(plan.shipments[0].note).toMatch(/doesn't deliver on Monday/);
  });

  it("barge-only vendor is excluded for a property with no barge", () => {
    const plan = planOrder({ property: prop("cocomaya"), vendors, products, lines: [line("cc-whispering", 6)], requestedDate: "2026-12-02" });
    expect(plan.shipments[0].excluded).toBe(true);
    expect(plan.charges).toHaveLength(0);
  });

  it("Valley buyers collect at Spanish Town: no Gun Creek fee", () => {
    const plan = planOrder({ property: prop("cocomaya"), vendors, products, lines: [line("rw-limes", 2)], requestedDate: "2026-12-02" });
    expect(plan.shipments[0].route).toBe("speedys_spanish_town");
    expect(plan.charges[0].charges.gunCreek).toBe(0);
    expect(plan.charges[0].charges.freight).toBeGreaterThan(0);
  });
});

describe("vendor minimums", () => {
  it("flags vendors below their minimum", async () => {
    const { minimumShortfalls } = await import("./planner");
    // TICO minimum $150; 2 cases Carib = $76
    const plan = planOrder({ property: prop("leverick-bay"), vendors, products, lines: [line("ti-carib", 2), line("rw-limes", 1)], requestedDate: "2026-12-01" });
    const short = minimumShortfalls(plan.shipments, vendors);
    expect(short).toHaveLength(1);
    expect(short[0].vendorId).toBe("tico");
    expect(short[0].missing).toBe(74);
  });
});

describe("Speedy's published timetable", () => {
  it("every sailing we plan around exists in the timetable", async () => {
    const { plannedSailings, speedysTimetable, speedys } = await import("./settings");
    const exists = (from: string, t: string) => speedysTimetable.some((s) => s.from === from && (s.times as readonly string[]).includes(t));
    for (const s of Object.values(plannedSailings)) expect(exists(s.from, s.sails)).toBe(true);
    expect(exists("Road Town", speedys.normal.sails)).toBe(true);
    expect(speedysTimetable.filter((s) => s.from === "Road Town").some((s) => (s.days as readonly number[]).includes(0))).toBe(false); // no Sunday
  });
});
