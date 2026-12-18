import { describe, expect, it } from "vitest";
import { alsoOrderedWith, deliveryDayOptions, earliestDeliveryDate, orderCutoff, planOrder, vendorConfirmBy } from "./planner";
import { properties, products, vendors } from "../data/mock/seed";

const prop = (id: string) => properties.find((p) => p.id === id)!;
const line = (productId: string, qty: number) => ({ productId, qty });

describe("planner", () => {
  it("before 10 am you can order for tomorrow; after, the day after", () => {
    // Wed 25/11/2026 9:00 Tortola = 13:00 UTC
    expect(earliestDeliveryDate(new Date("2026-11-25T13:00:00Z"))).toBe("2026-11-26");
    // Wed 25/11/2026 10:30 Tortola = 14:30 UTC
    expect(earliestDeliveryDate(new Date("2026-11-25T14:30:00Z"))).toBe("2026-11-27");
  });

  it("never offers Sunday; Saturday's and Monday's orders close at 10 am Friday", () => {
    // Friday 27/11 9:00 Tortola (13:00 UTC) → Saturday is next
    expect(deliveryDayOptions(new Date("2026-11-27T13:00:00Z"))[0]).toBe("2026-11-28");
    // Friday 27/11 2:47 pm Tortola → Saturday and Monday closed (late window over), next is Tuesday
    const days = deliveryDayOptions(new Date("2026-11-27T18:47:00Z"));
    expect(days[0]).toBe("2026-12-01");
    expect(days).not.toContain("2026-11-29");
    // Saturday or Sunday any time → Tuesday
    expect(earliestDeliveryDate(new Date("2026-11-28T15:00:00Z"))).toBe("2026-12-01");
    expect(earliestDeliveryDate(new Date("2026-11-29T15:00:00Z"))).toBe("2026-12-01");
  });

  it("Monday's cutoff, vendor confirmation and answers are on Friday", () => {
    expect(orderCutoff("2026-11-30").toISOString()).toBe("2026-11-27T14:00:00.000Z"); // Fri 10 am
    expect(vendorConfirmBy("2026-11-30").toISOString()).toBe("2026-11-27T17:00:00.000Z"); // Fri 1 pm
    expect(vendorConfirmBy("2026-12-01").toISOString()).toBe("2026-11-30T17:00:00.000Z"); // Mon 1 pm for Tue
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

describe("days MarketBVI doesn't work (founder, 13/12)", () => {
  it("no deliveries on 25 or 26 December; Monday 28/12 is ordered on Thursday 24/12", async () => {
    const { orderDay } = await import("./dates");
    const { deliveryDayOptions, isDeliveryDay } = await import("./planner");
    expect(isDeliveryDay("2026-12-25")).toBe(false);
    expect(isDeliveryDay("2026-12-26")).toBe(false);
    expect(orderDay("2026-12-28")).toBe("2026-12-24");
    const opts = deliveryDayOptions(new Date("2026-12-23T12:00:00Z"));
    expect(opts).not.toContain("2026-12-25");
    expect(opts).not.toContain("2026-12-26");
    expect(opts[0]).toBe("2026-12-24");
  });
});

describe("alsoOrderedWith (Friday's order covers Saturday and Monday)", () => {
  it("Saturday's order day also takes Monday's delivery", () => {
    expect(alsoOrderedWith("2026-12-19")).toBe("2026-12-21"); // Sat 19/12 → Mon 21/12, both ordered Fri 18/12
    expect(alsoOrderedWith("2026-12-22")).toBeNull(); // Tue → Wed is ordered on Tuesday
    expect(alsoOrderedWith("2026-12-24")).toBeNull(); // Thu 24/12 (ordered Wed) → Mon 28/12 (ordered Thu 24/12)
  });
});
