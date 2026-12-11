import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { paySettings } from "./settings";
import { mockRepo } from "../data/mock/mockRepo";
import { demoCards } from "../data/mock/cardProcessor";
import { properties } from "../data/mock/seed";
import { draftConfirmation } from "./confirm";
import { cannotMove, moveShipment, nextTravelDay } from "./reroute";
import type { VendorOrder } from "./types";

// These tests cover card charging; the trial records charges for bank transfer instead (bankTransfer.test.ts).
beforeAll(() => {
  paySettings.collectBy = "card";
});
afterAll(() => {
  paySettings.collectBy = "bank_transfer";
});

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

const desk = { who: "MarketBVI · Kay" };
const saba = properties.find((p) => p.id === "saba-rock")!;

/** Saba Rock, Tuesday 01/12 by Speedy's → Gun Creek. RiteWay always; Steakation too when `two`. */
async function placed(two = false) {
  vi.setSystemTime(new Date("2026-11-30T13:00:00Z")); // Monday 9 am
  const lines = [{ productId: "rw-limes", qty: 2 }, { productId: "rw-mahi", qty: 10 }];
  if (two) lines.push({ productId: "st-ribeye", qty: 12 });
  const { order, vendorOrders } = await mockRepo.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-01", lines, notes: {} }, "Chef Marco");
  return { orderId: order.id, vos: vendorOrders };
}
async function confirm(vo: VendorOrder) {
  const input = draftConfirmation(vo);
  input.boxesPacked = 3;
  return mockRepo.confirmVendorOrder(vo.vendorId, vo.id, input, { who: vo.vendorId });
}
const orderCharges = async (orderId: string) => (await mockRepo.listCardCharges("saba-rock")).filter((c) => c.kind === "order" && c.orderId === orderId);

beforeEach(async () => {
  await mockRepo.resetDemo();
  await mockRepo.setCard("saba-rock", demoCards.good, desk).catch(() => undefined);
});

describe("moving a shipment", () => {
  it("the day after: Monday–Saturday, the property's barge day for barges", () => {
    const s = { deliveryDate: "2026-12-05", route: "speedys_gun_creek" } as VendorOrder["shipment"]; // Saturday
    expect(nextTravelDay(s, saba)).toBe("2026-12-07"); // Monday, never Sunday
    const b = { deliveryDate: "2026-12-01", route: "barge" } as VendorOrder["shipment"]; // Saba Rock barge Tue/Thu/Sat
    expect(nextTravelDay(b, saba)).toBe("2026-12-03");
  });

  it("moves a vendor to the day after and tells the chef", async () => {
    const { orderId, vos } = await placed();
    const moved = await mockRepo.moveShipment(vos[0].id, { kind: "next_day" }, desk);
    expect(moved.shipment.deliveryDate).toBe("2026-12-02");
    expect(moved.shipment.eta).toBe("11:45");
    const order = (await mockRepo.getOrder("saba-rock", orderId))!.order;
    expect(order.estimatedCharges.map((d) => d.deliveryDate)).toEqual(["2026-12-02"]);
    expect(order.events.at(-1)).toMatchObject({ who: "MarketBVI · Kay", text: expect.stringMatching(/moved to Wednesday 02\/12.*Gun Creek around 11:45 am/) });
  });

  it("backup sailings: 1:30 from Road Town, 1:00 from Trellis Bay, with the new arrival", async () => {
    const { vos } = await placed();
    let vo = await mockRepo.moveShipment(vos[0].id, { kind: "sailing", to: "backupRoadTown" }, desk);
    expect(vo.shipment).toMatchObject({ sailing: "13:30", dropBy: "13:00", eta: "14:35", deliveryDate: "2026-12-01" });
    vo = await mockRepo.moveShipment(vos[0].id, { kind: "sailing", to: "backupTrellisBay" }, desk);
    expect(vo.shipment).toMatchObject({ sailing: "13:00", eta: "14:00", dropBy: "13:00", note: expect.stringMatching(/Trellis Bay/) });
    await expect(mockRepo.moveShipment(vos[0].id, { kind: "sailing", to: "backupTrellisBay" }, desk)).rejects.toThrow(/Already on that sailing/);
  });

  it("never once the boxes have left", async () => {
    const { vos } = await placed();
    const vo = await confirm(vos[0]);
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 3 }], { who: "RiteWay" }, { vendorId: "riteway" });
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "departed", count: 3 }], desk);
    await expect(mockRepo.moveShipment(vo.id, { kind: "next_day" }, desk)).rejects.toThrow(/already left/);
  });

  it("barge not running: up to 8 boxes go on Speedy's from Trellis Bay to Gun Creek", () => {
    const base = { id: "x", status: "confirmed", checkpoints: [], boxesPacked: 4, shipment: { route: "barge", deliveryDate: "2026-12-01", dropPoint: "trellis_bay_barge", sailing: null, eta: "14:00", arrivesAt: "your dock", estBoxes: 4 } } as unknown as VendorOrder;
    const r = moveShipment(base, { kind: "barge_to_speedys" }, saba, "Gourmet Foods");
    expect(r.shipment).toMatchObject({ route: "speedys_gun_creek", sailing: "13:00", eta: "14:00", arrivesAt: "Gun Creek", dropPoint: "trellis_bay_barge" });
    expect(cannotMove({ ...base, boxesPacked: 9 }, { kind: "barge_to_speedys" })).toMatch(/Too big/);
  });
});

describe("moving never charges the buyer twice", () => {
  it("alone on its day: the card charge moves with it", async () => {
    const { orderId, vos } = await placed();
    await confirm(vos[0]); // all vendors confirmed → charged
    const before = await orderCharges(orderId);
    expect(before).toHaveLength(1);
    await mockRepo.moveShipment(vos[0].id, { kind: "next_day" }, desk);
    await mockRepo.runDueJobs(new Date());
    const after = await orderCharges(orderId);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: before[0].id, amount: before[0].amount, deliveryDate: "2026-12-02" });
  });

  it("other vendors stay: the new day is covered by the charge already made", async () => {
    const { orderId, vos } = await placed(true);
    for (const v of vos) await confirm(v);
    const charged = await orderCharges(orderId);
    expect(charged).toHaveLength(1);
    await mockRepo.moveShipment(vos[1].id, { kind: "next_day" }, desk);
    await mockRepo.runDueJobs(new Date());
    const after = await orderCharges(orderId);
    expect(after).toHaveLength(2);
    const covered = after.find((c) => c.deliveryDate === "2026-12-02")!;
    expect(covered.amount).toBe(0);
    expect(after.reduce((n, c) => n + c.amount, 0)).toBe(charged[0].amount);
  });
});

describe("every car run to Gun Creek is charged (founder 11/12)", () => {
  const transport = async (orderId: string) => (await mockRepo.listCardCharges("saba-rock")).filter((c) => c.kind === "transport" && c.orderId === orderId);

  it("a vendor moved to another day while the car still runs today: the extra run is charged", async () => {
    const { orderId, vos } = await placed(true);
    for (const v of vos) await confirm(v);
    await mockRepo.moveShipment(vos[1].id, { kind: "next_day" }, desk);
    const [t] = await transport(orderId);
    expect(t).toMatchObject({ deliveryDate: "2026-12-02", gunCreek: 35, freight: 0, service: 0, amount: 35, status: "charged" });
    const order = (await mockRepo.getOrder("saba-rock", orderId))!.order;
    expect(order.events.at(-1)!.text).toMatch(/Extra run to Gun Creek for .*\$35\.00 charged/);
  });

  it("a later sailing the same day is another run too", async () => {
    const { orderId, vos } = await placed(true);
    for (const v of vos) await confirm(v);
    await mockRepo.moveShipment(vos[1].id, { kind: "sailing", to: "backupRoadTown" }, desk);
    expect((await transport(orderId)).map((c) => c.deliveryDate)).toEqual(["2026-12-01"]);
  });

  it("the whole order moves: one run, no extra charge", async () => {
    const { orderId, vos } = await placed();
    await confirm(vos[0]);
    await mockRepo.moveShipment(vos[0].id, { kind: "next_day" }, desk);
    expect(await transport(orderId)).toEqual([]);
  });

  it("an order split across two days at planning pays for both runs", async () => {
    // Steakation delivers Tue/Thu/Sat: asked for Wednesday, it comes Thursday — two Gun Creek runs.
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
    const { order } = await mockRepo.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-02", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "st-ribeye", qty: 12 }], notes: {} }, "Chef Marco");
    expect(order.estimatedCharges.map((d) => [d.deliveryDate, d.charges.gunCreek])).toEqual([["2026-12-02", 35], ["2026-12-03", 35]]);
  });
});
