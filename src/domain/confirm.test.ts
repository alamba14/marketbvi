import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { paySettings } from "./settings";
import { mockRepo } from "../data/mock/mockRepo";
import { vendors } from "../data/mock/seed";
import { applyConfirmation, confirmUrgency, changeCount, chargesForVendorOrders, confirmedGoods, describeChange, draftConfirmation, newDayOptions, validateConfirmation, weighed } from "./confirm";
import { gunCreekShare } from "./money";
import type { VendorOrder } from "./types";

// These tests cover card charging; the trial records charges for bank transfer instead (bankTransfer.test.ts).
beforeAll(() => {
  paySettings.collectBy = "card";
});
afterAll(() => {
  paySettings.collectBy = "bank_transfer";
});

const gf = vendors.find((v) => v.id === "gourmet-foods")!;
const st = vendors.find((v) => v.id === "steakation")!;
const at = "2026-11-30T23:00:00Z";

let vo: VendorOrder;
// Orders are placed on Thursday 26/11 midday, before every cutoff used here.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

beforeEach(async () => {
  vi.setSystemTime(new Date("2026-11-26T16:00:00Z"));
  await mockRepo.resetDemo();
  // Leverick Bay, Tuesday 01/12: Gourmet Foods 3 × frozen mahi ($89), 10 lb lamb ($18.50)
  const { vendorOrders } = await mockRepo.placeOrder(
    { propertyId: "leverick-bay", deliveryDate: "2026-12-01", lines: [{ productId: "gf-mahi-frozen", qty: 3 }, { productId: "gf-lamb", qty: 10 }], notes: {} },
    "Chef Dwayne",
  );
  vo = vendorOrders[0];
});

describe("vendor confirmation", () => {
  it("confirming as ordered = confirmed, no changes", () => {
    const next = applyConfirmation(vo, draftConfirmation(vo), gf, "Gourmet Foods office", at);
    expect(next.status).toBe("confirmed");
    expect(changeCount(next)).toBe(0);
    expect(next.lines.every((l) => l.qtyConfirmed === l.qtyOrdered)).toBe(true);
    expect(next.boxesPacked).toBe(vo.shipment.estBoxes);
  });

  it("fewer than ordered becomes a short; zero becomes out", () => {
    const input = draftConfirmation(vo);
    const [mahi, lamb] = vo.lines;
    input.lines[mahi.id] = { qtyConfirmed: 2, change: null };
    input.lines[lamb.id] = { qtyConfirmed: 0, change: null };
    const next = applyConfirmation(vo, input, gf, "GF", at);
    expect(next.status).toBe("confirmed_with_changes");
    expect(next.lines[0].change?.kind).toBe("short");
    expect(next.lines[1].change?.kind).toBe("out");
    expect(describeChange(next.lines[0])).toBe("Mahi mahi portions, frozen: 2 of 3 cases");
    expect(changeCount(next)).toBe(2);
  });

  it("swap and price change count toward the confirmed value", () => {
    const input = draftConfirmation(vo);
    const [mahi, lamb] = vo.lines;
    input.lines[mahi.id] = { qtyConfirmed: 0, change: { kind: "swap", productId: "gf-shrimp", name: "Shrimp 16/20, frozen", pack: "Case 10 lb", unit: "case", qty: 2, price: 145 } };
    input.lines[lamb.id] = { qtyConfirmed: 10, change: { kind: "price", newPrice: 19.75 } };
    const next = applyConfirmation(vo, input, gf, "GF", at);
    expect(confirmedGoods(next)).toBe(2 * 145 + 10 * 19.75);
    expect(describeChange(next.lines[1])).toBe("Silver Fern lamb rack: price $18.50 → $19.75/lb");
  });

  it("rejects bad input", () => {
    const input = draftConfirmation(vo);
    input.boxesPacked = 0;
    expect(validateConfirmation(vo, input, gf)).toContain("How many boxes did you pack?");
    input.boxesPacked = 2;
    input.heavyBoxesPacked = 3;
    expect(validateConfirmation(vo, input, gf)).toContain("Heavy boxes can't be more than boxes packed");
    input.heavyBoxesPacked = 0;
    input.lines[vo.lines[1].id] = { qtyConfirmed: 10, change: { kind: "price", newPrice: 18.5 } };
    expect(validateConfirmation(vo, input, gf)[0]).toMatch(/same as the old one/);
  });

  it("everything out: 0 boxes is fine", () => {
    const input = draftConfirmation(vo);
    for (const l of vo.lines) input.lines[l.id] = { qtyConfirmed: 0, change: null };
    input.boxesPacked = 0;
    input.heavyBoxesPacked = 0;
    expect(validateConfirmation(vo, input, gf)).toEqual([]);
  });

  it("another day must be one the vendor delivers, after the original, never Sunday", () => {
    const input = draftConfirmation(vo);
    input.newDayOffer = "2026-12-06"; // Sunday
    expect(validateConfirmation(vo, input, gf)).toContain("No deliveries on Sunday");
    input.newDayOffer = "2026-11-30";
    expect(validateConfirmation(vo, input, gf)).toContain("The new day must be after the original day");
    input.newDayOffer = "2026-12-02"; // Wednesday — Steakation only Tue/Thu/Sat
    expect(validateConfirmation(vo, input, st)[0]).toMatch(/doesn't deliver/);
    expect(newDayOptions(vo, st)).toEqual(["2026-12-03", "2026-12-05", "2026-12-08", "2026-12-10"]);
  });

  it("another day is never a day MarketBVI is closed (25 and 26 December)", () => {
    const xmas = { ...vo, shipment: { ...vo.shipment, deliveryDate: "2026-12-24" } };
    expect(newDayOptions(xmas, gf)).not.toContain("2026-12-25");
    expect(newDayOptions(xmas, gf)).not.toContain("2026-12-26");
    expect(newDayOptions(xmas, gf)[0]).toBe("2026-12-28");
    const input = draftConfirmation(xmas);
    input.newDayOffer = "2026-12-25";
    expect(validateConfirmation(xmas, input, gf)[0]).toMatch(/No deliveries on Friday 25\/12/);
  });

  it("charges use packed boxes once confirmed", () => {
    const input = draftConfirmation(vo);
    input.boxesPacked = 5;
    const next = applyConfirmation(vo, input, gf, "GF", at);
    const [day] = chargesForVendorOrders([next]);
    expect(day.charges.gunCreek).toBe(35 + 2 * 8); // 5 boxes
    expect(day.charges.freight).toBe(5 * 6);
  });
});

describe("repo: confirming updates the order", () => {
  it("order becomes confirmed when every vendor has confirmed, and the thread logs it", async () => {
    const r = await mockRepo.confirmVendorOrder("gourmet-foods", vo.id, draftConfirmation(vo), { who: "Gourmet Foods office" });
    expect(r.status).toBe("confirmed");
    const got = await mockRepo.getOrder("leverick-bay", vo.orderId);
    expect(got!.order.status).toBe("confirmed");
    expect(got!.order.events.some((e) => /Gourmet Foods confirmed/.test(e.text))).toBe(true);
    expect(got!.order.events.at(-1)!.text).toMatch(/charged to Visa •••• 4242/); // every vendor confirmed → card charged
  });

  it("a vendor can't confirm another vendor's order", async () => {
    await expect(mockRepo.confirmVendorOrder("tico", vo.id, draftConfirmation(vo), { who: "TICO" })).rejects.toThrow();
  });

  it("order desk confirming on behalf is logged as such", async () => {
    await mockRepo.confirmVendorOrder("gourmet-foods", vo.id, draftConfirmation(vo), { who: "MarketBVI · Order desk", onBehalfOf: "Gourmet Foods" });
    const got = await mockRepo.getOrder("leverick-bay", vo.orderId);
    expect(got!.order.events.find((e) => /confirmed/.test(e.text))).toMatchObject({ who: "MarketBVI · Order desk", onBehalfOf: "Gourmet Foods" });
  });
});

describe("order desk urgency", () => {
  it("waiting before 1 pm, due 1–1:15, late after 1:15 (the weekday before)", () => {
    // delivery Tue 01/12 → order day Mon 30/11; 13:00 Tortola = 17:00 UTC
    expect(confirmUrgency(vo, new Date("2026-11-30T16:59:00Z"))).toBe("waiting");
    expect(confirmUrgency(vo, new Date("2026-11-30T17:10:00Z"))).toBe("due_now");
    expect(confirmUrgency(vo, new Date("2026-11-30T17:16:00Z"))).toBe("late");
  });
  it("a late addition is waited for until 2:30 pm", () => {
    const late = { ...vo, confirmBy: "2026-11-30T18:30:00.000Z" };
    expect(confirmUrgency(late, new Date("2026-11-30T18:00:00Z"))).toBe("waiting");
    expect(confirmUrgency(late, new Date("2026-11-30T18:50:00Z"))).toBe("late");
  });
});

describe("weighed lines on the buyer's order (round 3)", () => {
  const base = { id: "l1", productId: "rw-mahi", name: "Mahi", pack: "per lb", unit: "lb", price: 12.49, qtyOrdered: 12, qtyConfirmed: 11.6, answer: null } as unknown as import("./types").OrderLine;
  it("shows the real weight at the line price", () => {
    expect(weighed(base)).toEqual({ qty: 11.6, amount: 144.88 });
  });
  it("still shows it when the vendor also changed the price: the new price unless declined", () => {
    const priced = { ...base, change: { kind: "price", newPrice: 13 } } as typeof base;
    expect(weighed(priced)).toEqual({ qty: 11.6, amount: 150.8 });
    expect(weighed({ ...priced, answer: { choice: "decline", by: "x", at: "x" } })).toEqual({ qty: 11.6, amount: 144.88 });
  });
  it("not for swaps, shortages or the ordered weight", () => {
    expect(weighed({ ...base, qtyConfirmed: 12 })).toBeNull();
    expect(weighed({ ...base, change: { kind: "short" } } as typeof base)).toBeNull();
  });
});

describe("Gun Creek: one fee per trip across a kitchen's orders (founder, 5/12)", () => {
  it("a second order on the same sailing shares the trip; on another sailing it pays its own", async () => {
    const first = vo; // MB-…: Gourmet Foods, Tuesday, 10:40 sailing
    const { order, vendorOrders: second } = await mockRepo.placeOrder(
      { propertyId: "leverick-bay", deliveryDate: "2026-12-01", lines: [{ productId: "st-ribeye", qty: 6 }], notes: {} },
      "Chef Dwayne",
    );
    expect(second[0].shipment.route).toBe("speedys_gun_creek");
    expect(second[0].shipment.sailing).toBe(first.shipment.sailing);
    const b1 = first.shipment.estBoxes;
    const b2 = second[0].shipment.estBoxes;
    const shared = chargesForVendorOrders(second, [first])[0].charges.gunCreek;
    expect(shared).toBe(gunCreekShare(b2, b1));
    expect(order.estimatedCharges[0].charges.gunCreek).toBe(shared); // what the kitchen sees = what is charged
    // the first order never pays more because a later one joined
    expect(chargesForVendorOrders([first], second)[0].charges.gunCreek).toBe(35);
    // moved to the 1:30 pm sailing (vendor missed the 10:40): still the planned trip for the kitchen, which is
    // never charged for the extra run (founder 13/12; trial rehearsal 02/01 charged Ikigai $70 instead of $43)
    const moved = second.map((v) => ({ ...v, shipment: { ...v.shipment, sailing: "13:30" } }));
    expect(chargesForVendorOrders(moved, [first])[0].charges.gunCreek).toBe(shared);
  });
});
