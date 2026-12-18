import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockRepo } from "../data/mock/mockRepo";
import { draftConfirmation } from "./confirm";
import { autoAcceptDue, canDrop, chain, etaMessage, nextStage, recordCheckpoint, stagesFor, validateCheckIn } from "./delivery";
import type { VendorOrder } from "./types";

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

const desk = { who: "MarketBVI · Kay" };
const driver = { who: "Driver, Leroy" };
const chef = { who: "Chef Marco" };

/** Saba Rock, Tuesday 01/12 (Speedy's → Gun Creek): RiteWay 2 cases limes ($58) confirmed with 3 boxes. */
async function confirmedOrder(): Promise<{ vo: VendorOrder; orderId: string }> {
  vi.setSystemTime(new Date("2026-11-30T13:00:00Z")); // Mon 9 am
  const { order, vendorOrders } = await mockRepo.placeOrder(
    { propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "rw-mahi", qty: 10 }], notes: {} },
    "Chef Marco",
  );
  const input = draftConfirmation(vendorOrders[0]);
  input.boxesPacked = 3;
  const vo = await mockRepo.confirmVendorOrder("riteway", vendorOrders[0].id, input, { who: "RiteWay" });
  return { vo, orderId: order.id };
}

let vo: VendorOrder;
let orderId: string;
beforeEach(async () => {
  await mockRepo.resetDemo();
  ({ vo, orderId } = await confirmedOrder());
});

const fresh = async () => (await mockRepo.getVendorOrder("riteway", vo.id))!;

describe("box count chain", () => {
  it("the server refuses a drop days before delivery (round 3)", async () => {
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z")); // Mon 9 am, order for Thursday
    const { vendorOrders } = await mockRepo.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-03", lines: [{ productId: "rw-limes", qty: 2 }], notes: {} }, "Chef Marco");
    const input = draftConfirmation(vendorOrders[0]);
    input.boxesPacked = 1;
    const thu = await mockRepo.confirmVendorOrder("riteway", vendorOrders[0].id, input, { who: "RiteWay" });
    const drop = () => mockRepo.recordCheckpoints([{ vendorOrderId: thu.id, stage: "dropped", count: 1 }], { who: "RiteWay" }, { vendorId: "riteway" });
    await expect(drop()).rejects.toThrow("Too early");
    vi.setSystemTime(new Date("2026-12-03T00:30:00Z")); // Wed 8:30 pm Tortola
    await drop();
    expect(nextStage((await mockRepo.getVendorOrder("riteway", thu.id))!)).toBe("departed");
  });

  it("Gun Creek route: drop → ferry → Spanish Town → Gun Creek → check-in", () => {
    expect(stagesFor("speedys_gun_creek")).toEqual(["packed", "dropped", "departed", "collected", "handed_over", "checked_in"]);
    expect(stagesFor("barge")).toEqual(["packed", "dropped", "departed", "checked_in"]);
    expect(nextStage(vo)).toBe("dropped");
    expect(canDrop(vo)).toBe(true);
  });

  it("steps can't be skipped and counts must be whole boxes", () => {
    expect(() => recordCheckpoint(vo, { stage: "departed", count: 3, at: "x", by: "x" })).toThrow(/Next step is At Speedy's/);
    expect(() => recordCheckpoint(vo, { stage: "dropped", count: 2.5, at: "x", by: "x" })).toThrow(/Count the boxes/);
  });

  it("can't drop while changes are waiting for the chef", () => {
    const pending: VendorOrder = { ...vo, lines: [{ ...vo.lines[0], change: { kind: "short" }, qtyConfirmed: 1, answer: null }, vo.lines[1]] };
    expect(canDrop(pending)).toBe(false);
  });

  it("a full day: every count matches → green chain, order arrived, no problems", async () => {
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 3, receiver: "Speedy's clerk Ana" }], { who: "RiteWay" }, { vendorId: "riteway" });
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "departed", count: 3 }], desk);
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "collected", count: 3 }], driver);
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "handed_over", count: 3, receiver: "Capt. Joe, Saba Rock boat" }], driver);
    const cur = await fresh();
    expect(chain(cur).map((c) => c.ok)).toEqual([true, true, true, true, true, null]);
    expect(cur.status).toBe("handed_over");
    const got = (await mockRepo.getOrder("saba-rock", orderId))!;
    expect(got.order.status).toBe("arrived");
    expect(got.order.events.some((e) => e.text.startsWith("ETA sent — MarketBVI: 3 boxes for Saba Rock on Speedy's 10:40 am sailing"))).toBe(true);
    expect(await mockRepo.listProblems()).toHaveLength(0);
  });

  it("a count that doesn't match creates a Problem due in 4 h", async () => {
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 3 }], { who: "RiteWay" }, { vendorId: "riteway" });
    const r = await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "departed", count: 2 }], desk);
    expect(r.mismatches).toBe(1);
    const [p] = await mockRepo.listProblems();
    expect(p).toMatchObject({ kind: "count_off", expected: 3, got: 2, stage: "departed", status: "open" });
    expect(Date.parse(p.dueBy) - Date.parse(p.createdAt)).toBe(4 * 3600_000);
    expect(chain(await fresh())[2]).toMatchObject({ count: 2, ok: false });
    await mockRepo.sortProblem(p.id, "Typo — Speedy's receipt says 3", desk);
    expect((await mockRepo.listProblems())[0].status).toBe("sorted");
  });

  it("a box missing at the drop is raised once, not again at every later step", async () => {
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 2 }], { who: "RiteWay" }, { vendorId: "riteway" });
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "departed", count: 2 }], desk);
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "collected", count: 2 }], driver);
    expect(await mockRepo.listProblems()).toHaveLength(1);
    expect(chain(await fresh()).slice(1, 4).map((c) => c.ok)).toEqual([false, false, false]); // still coral vs packed
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "handed_over", count: 1, receiver: "Joe" }], driver);
    expect(await mockRepo.listProblems()).toHaveLength(2); // a second box went missing
  });

  it("a vendor can't record another vendor's drop", async () => {
    await expect(mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 3 }], { who: "TICO" }, { vendorId: "tico" })).rejects.toThrow();
  });

  it("ETA message for the boat captain", () => {
    const sent = { ...vo, checkpoints: [{ stage: "departed" as const, count: 3, at: "x", by: "x" }] };
    expect(etaMessage("Saba Rock", [sent])).toBe(`MarketBVI: 3 boxes for Saba Rock on Speedy's 10:40 am sailing, Tuesday 01/12. At Gun Creek around 11:45 am. Orders ${orderId}.`);
  });
});

describe("check-in and credits", () => {
  async function deliver() {
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 3 }], { who: "RiteWay" }, { vendorId: "riteway" });
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "departed", count: 3 }], desk);
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "collected", count: 3 }], driver);
    vi.setSystemTime(new Date("2026-12-01T15:50:00Z")); // Tue 11:50
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "handed_over", count: 3, receiver: "Capt. Joe" }], driver);
    return fresh();
  }

  it("photo required for problems except short; quantity within what was sent", async () => {
    const cur = await deliver();
    const [limes, mahi] = cur.lines;
    const errs = validateCheckIn(cur, {
      boxes: 3, signedBy: "Marco",
      lines: [{ lineId: limes.id, result: "problem", reason: "damaged", qty: 1 }, { lineId: mahi.id, result: "problem", reason: "short", qty: 11 }],
    });
    expect(errs).toContain("Limes: add a photo");
    expect(errs).toContain("Mahi mahi fillet, fresh: how many (up to 10 lb)?");
  });

  it("problem lines become credit requests the vendor answers; order checked in", async () => {
    const cur = await deliver();
    const [limes, mahi] = cur.lines;
    const done = await mockRepo.checkIn("saba-rock", cur.id, {
      boxes: 3, signedBy: "Marco", tempF: 38,
      lines: [{ lineId: limes.id, result: "problem", reason: "damaged", qty: 1, photo: "data:image/jpeg;base64,xx", note: "Crushed case" }, { lineId: mahi.id, result: "ok" }],
    }, chef);
    expect(done.status).toBe("checked_in");
    expect(done.credits).toEqual([expect.objectContaining({ reason: "damaged", qty: 1, amount: 58, status: "requested" })]);
    const got = (await mockRepo.getOrder("saba-rock", orderId))!;
    expect(got.order.status).toBe("checked_in");
    await mockRepo.answerCredit("riteway", cur.id, done.credits[0].id, "approved", { who: "RiteWay office" });
    expect((await fresh()).credits[0].status).toBe("approved");
    await expect(mockRepo.answerCredit("riteway", cur.id, done.credits[0].id, "disputed", { who: "x" }, "no")).rejects.toThrow(/Already answered/);
  });

  it("checking in fewer boxes than packed raises a Problem", async () => {
    const cur = await deliver();
    await mockRepo.checkIn("saba-rock", cur.id, { boxes: 2, signedBy: "Marco", lines: cur.lines.map((l) => ({ lineId: l.id, result: "ok" as const })) }, chef);
    expect((await mockRepo.listProblems())[0]).toMatchObject({ stage: "checked_in", expected: 3, got: 2 });
  });

  it("48 h after hand-over the delivery is accepted automatically", async () => {
    const cur = await deliver();
    expect(autoAcceptDue(cur, new Date("2026-12-03T15:49:00Z"))).toBe(false);
    expect(await mockRepo.runDueJobs(new Date("2026-12-03T15:51:00Z"))).toBe(1);
    const after = await fresh();
    expect(after.checkIn).toMatchObject({ boxes: 3, signedBy: "Accepted automatically after 48 h" });
    expect(after.credits).toHaveLength(0);
  });

  it("driver reports no boat at Gun Creek → Problem for the order desk", async () => {
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 3 }], { who: "RiteWay" }, { vendorId: "riteway" });
    await mockRepo.reportNoBoat("saba-rock", "2026-12-01", driver);
    expect((await mockRepo.listProblems())[0]).toMatchObject({ kind: "no_boat", propertyId: "saba-rock" });
  });
});

describe("nothing to deliver (round 5)", () => {
  it("a vendor order with every line out and 0 boxes has no next step", async () => {
    const { nothingToDeliver, nextStage } = await import("./delivery");
    const vo = { status: "confirmed_with_changes", boxesPacked: 0, checkpoints: [], lines: [{ id: "l", qtyOrdered: 2, qtyConfirmed: 0, change: { kind: "out" }, answer: { choice: "fine" } }], shipment: { route: "speedys_gun_creek" } } as never;
    expect(nothingToDeliver(vo)).toBe(true);
    expect(nextStage(vo)).toBeNull();
  });
});

describe("box labels (the same on the confirm screen and at the drop)", () => {
  it("order, kitchen, where it goes, which box — never 'your dock' from the vendor's side", async () => {
    const { boxLabel } = await import("./delivery");
    const gc = { orderId: "MB-9001", shipment: { arrivesAt: "Gun Creek" } } as VendorOrder;
    expect(boxLabel(gc, "Saba Rock", 1, 2)).toBe("MB-9001 · Saba Rock · Gun Creek · 1 of 2");
    const barge = { orderId: "MB-9002", shipment: { arrivesAt: "your dock" } } as VendorOrder;
    expect(boxLabel(barge, "Oil Nut Bay", 3, 3)).toBe("MB-9002 · Oil Nut Bay · the kitchen's dock · 3 of 3");
    expect(boxLabel(gc, "", 1, 1)).toBe("MB-9001 · Gun Creek · 1 of 1");
  });
});
