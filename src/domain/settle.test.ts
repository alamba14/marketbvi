import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { paySettings } from "./settings";
import { demoCards } from "../data/mock/cardProcessor";
import { localStore, mockRepo } from "../data/mock/mockRepo";
import { mockProcessor } from "../data/mock/cardProcessor";
import { createMarketService } from "../data/core/service";
import { products, properties, vendors } from "../data/mock/seed";
import { draftConfirmation } from "./confirm";
import { autoAcceptInput } from "./delivery";
import { bankFileCsv, payDateFor, runStatus, statementFor, weekStart } from "./settle";
import type { VendorOrder } from "./types";

// These tests cover card charging; the trial records charges for bank transfer instead (bankTransfer.test.ts).
beforeAll(() => {
  paySettings.collectBy = "card";
  paySettings.bankDetailsRequired = true; // these cover the bank file; the trial keeps banks on hold (bankLater.test.ts)
});
afterAll(() => {
  paySettings.collectBy = "bank_transfer";
  paySettings.bankDetailsRequired = false;
});

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

const desk = { who: "MarketBVI · Kay" };
const saba = properties.find((p) => p.id === "saba-rock")!;

/** Saba Rock orders for Tue 01/12: RiteWay 2 × limes ($116) and Gourmet Foods 2 × frozen mahi ($178). */
async function placeSaba(propertyId = "saba-rock") {
  vi.setSystemTime(new Date("2026-11-30T13:00:00Z")); // Mon 9 am
  return mockRepo.placeOrder(
    { propertyId, deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "gf-mahi-frozen", qty: 2 }], notes: {} },
    "Chef",
  );
}
async function confirm(vo: VendorOrder, boxes: number) {
  const input = draftConfirmation(vo);
  input.boxesPacked = boxes;
  input.heavyBoxesPacked = 0;
  return mockRepo.confirmVendorOrder(vo.vendorId, vo.id, input, { who: vo.vendorId });
}
/** Drop → ferry → Spanish Town → Gun Creek → checked in, all counts matching. */
async function deliver(vo: VendorOrder, propertyId = "saba-rock") {
  const b = vo.boxesPacked!;
  for (const stage of ["dropped", "departed", "collected", "handed_over"] as const) {
    await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage, count: b, receiver: "x" }], desk);
  }
  const cur = (await mockRepo.getVendorOrder(vo.vendorId, vo.id))!;
  return mockRepo.checkIn(propertyId, vo.id, { ...autoAcceptInput(cur), signedBy: "Marco" }, { who: "Chef" });
}

beforeEach(async () => {
  await mockRepo.resetDemo();
});

describe("card charge at confirmation", () => {
  it("charges once every vendor on the order-day has confirmed", async () => {
    const { vendorOrders } = await placeSaba();
    const [rw, gf] = vendorOrders.sort((a, b) => a.vendorId.localeCompare(b.vendorId)).reverse(); // riteway, gourmet-foods
    await confirm(rw, 1);
    expect(await mockRepo.listCardCharges("saba-rock")).toHaveLength(0); // Gourmet Foods still open
    await confirm(gf, 2);
    const [c] = await mockRepo.listCardCharges("saba-rock");
    // goods $294 → 15% $44.10; Gun Creek 3 boxes $35; freight 3 × $6 = $18; no card fee (founder, 8/12) → $97.10
    expect(c).toMatchObject({ kind: "order", status: "charged", service: 44.1, gunCreek: 35, freight: 18, cardFee: 0, amount: 97.1, card: "Visa •••• 4242" });
  });

  it("at 9:30 pm it charges for the vendors that did confirm", async () => {
    const { vendorOrders } = await placeSaba();
    await confirm(vendorOrders.find((v) => v.vendorId === "riteway")!, 1);
    await mockRepo.runDueJobs(new Date("2026-12-01T01:31:00Z")); // Mon 9:31 pm
    const [c] = await mockRepo.listCardCharges("saba-rock");
    expect(c).toMatchObject({ service: 17.4, gunCreek: 35, freight: 6 }); // 15% of $116
  });

  it("a declined card: order still goes out, retried after 24 h, orders pause after 3 days", async () => {
    const { vendorOrders } = await placeSaba("leverick-bay");
    await mockRepo.setCard("leverick-bay", demoCards.declining, desk);
    for (const v of vendorOrders) await confirm(v, 1);
    let [c] = await mockRepo.listCardCharges("leverick-bay");
    expect(c).toMatchObject({ status: "failed", failReason: "Card declined", attempts: 1 });
    vi.setSystemTime(new Date("2026-12-01T17:00:00Z"));
    await mockRepo.runDueJobs(new Date());
    [c] = await mockRepo.listCardCharges("leverick-bay");
    expect(c.attempts).toBe(2);
    vi.setSystemTime(new Date("2026-12-03T17:00:00Z")); // 3 days after first failure
    await expect(
      mockRepo.placeOrder({ propertyId: "leverick-bay", deliveryDate: "2026-12-05", lines: [{ productId: "rw-limes", qty: 1 }], notes: {} }, "Chef"),
    ).rejects.toThrow(/paused/);
    await mockRepo.setCard("leverick-bay", demoCards.good, desk);
    expect((await mockRepo.retryCharge(c.id, desk)).status).toBe("charged");
  });
});

describe("weekly adjustment", () => {
  it("an approved $58 credit refunds the 15% once, after the week ends", async () => {
    const { vendorOrders } = await placeSaba();
    for (const v of vendorOrders) await confirm(v, v.vendorId === "riteway" ? 1 : 2);
    const rw = (await mockRepo.listVendorOrders("riteway"))[0];
    for (const stage of ["dropped", "departed", "collected", "handed_over"] as const) await mockRepo.recordCheckpoints([{ vendorOrderId: rw.id, stage, count: 1, receiver: "x" }], desk);
    const done = await mockRepo.checkIn("saba-rock", rw.id, {
      boxes: 1, signedBy: "Marco",
      lines: [{ lineId: rw.lines[0].id, result: "problem", reason: "damaged", qty: 1, photo: "data:x" }],
    }, { who: "Chef" });
    await mockRepo.answerCredit("riteway", rw.id, done.credits[0].id, "approved", { who: "RiteWay" });
    await deliver((await mockRepo.listVendorOrders("gourmet-foods"))[0]);

    expect(await mockRepo.runAdjustments(desk)).toBe(0); // week of 30/11 not over yet
    vi.setSystemTime(new Date("2026-12-07T14:00:00Z")); // Monday after
    expect(weekStart("2026-12-01")).toBe("2026-11-30");
    expect(await mockRepo.runAdjustments(desk)).toBe(1);
    const adj = (await mockRepo.listCardCharges("saba-rock")).find((c) => c.kind === "adjustment")!;
    // delivered $294 − $58 = $236 → 15% = $35.40; charged $44.10 → −$8.70; fee −$0.30 → −$9.00
    expect(adj).toMatchObject({ status: "refunded", service: -8.7, cardFee: 0, amount: -8.7, gunCreek: 0, freight: 0 });
    expect(await mockRepo.runAdjustments(desk, true)).toBe(0); // never twice
  });

  it("a refund to a declining card is made once and retried, never made again", async () => {
    const { vendorOrders } = await placeSaba();
    for (const v of vendorOrders) await confirm(v, v.vendorId === "riteway" ? 1 : 2);
    const rw = (await mockRepo.listVendorOrders("riteway"))[0];
    for (const stage of ["dropped", "departed", "collected", "handed_over"] as const) await mockRepo.recordCheckpoints([{ vendorOrderId: rw.id, stage, count: 1, receiver: "x" }], desk);
    const done = await mockRepo.checkIn("saba-rock", rw.id, { boxes: 1, signedBy: "Marco", lines: [{ lineId: rw.lines[0].id, result: "problem", reason: "damaged", qty: 1, photo: "data:x" }] }, { who: "Chef" });
    await mockRepo.answerCredit("riteway", rw.id, done.credits[0].id, "approved", { who: "RiteWay" });
    await deliver((await mockRepo.listVendorOrders("gourmet-foods"))[0]);
    await mockRepo.setCard("saba-rock", demoCards.declining, desk);
    vi.setSystemTime(new Date("2026-12-07T14:00:00Z"));
    expect(await mockRepo.runAdjustments(desk)).toBe(1);
    expect(await mockRepo.runAdjustments(desk)).toBe(0); // the failed refund is retried, not made again
    expect(await mockRepo.runAdjustments(desk, true)).toBe(0);
    const adjs = (await mockRepo.listCardCharges("saba-rock")).filter((c) => c.kind === "adjustment");
    expect(adjs).toHaveLength(1);
    expect(adjs[0].status).toBe("failed");
  });
});

describe("month statement and pay run", () => {
  async function decemberWithHeldCredit() {
    const { vendorOrders } = await placeSaba();
    for (const v of vendorOrders) await confirm(v, 1);
    const [rw0, gf0] = [vendorOrders.find((v) => v.vendorId === "riteway")!, vendorOrders.find((v) => v.vendorId === "gourmet-foods")!];
    await deliver((await mockRepo.getVendorOrder("riteway", rw0.id))!);
    const gf = (await mockRepo.getVendorOrder("gourmet-foods", gf0.id))!;
    for (const stage of ["dropped", "departed", "collected", "handed_over"] as const) await mockRepo.recordCheckpoints([{ vendorOrderId: gf.id, stage, count: 1, receiver: "x" }], desk);
    const checked = await mockRepo.checkIn("saba-rock", gf.id, { boxes: 1, signedBy: "Marco", lines: [{ lineId: gf.lines[0].id, result: "problem", reason: "too_warm", qty: 1, photo: "data:x" }] }, { who: "Chef" });
    await mockRepo.answerCredit("gourmet-foods", gf.id, checked.credits[0].id, "disputed", { who: "GF" }, "Left our store frozen");
    return { gf: checked };
  }

  it("invoices − approved credits; a disputed credit is held, everything else is paid", async () => {
    await decemberWithHeldCredit();
    const vos = await mockRepo.listAllVendorOrders();
    const rw = statementFor(saba, "riteway", "2026-12", vos, []);
    const gf = statementFor(saba, "gourmet-foods", "2026-12", vos, []);
    expect(rw).toMatchObject({ goods: 116, credits: 0, held: 0, toPay: 116 });
    expect(gf).toMatchObject({ goods: 178, credits: 0, held: 89, toPay: 89 });
    // One window for everyone (17/12): statement opens on the 1st, paid by the 3rd.
    // January 2027: the 1st is a holiday, the 2nd and 3rd a weekend, so the first business day after: Monday 4th.
    expect(payDateFor(saba, "2026-12")).toBe("2027-01-04");
    expect(payDateFor(saba, "2027-01")).toBe("2027-02-03"); // Wednesday
    expect(payDateFor(saba, "2027-03")).toBe("2027-04-02"); // the 3rd is a Saturday: Friday 2nd
    expect(runStatus(saba, "2026-12", undefined, "2026-12-31")).toBe("open");
    expect(runStatus(saba, "2026-12", undefined, "2027-01-01")).toBe("preview");
    expect(runStatus(saba, "2026-12", undefined, "2027-01-04")).toBe("due");
    expect(runStatus(saba, "2026-12", undefined, "2027-01-08")).toBe("late");
  });

  it("won't approve a pay day with a vendor that has no bank details (round 3)", async () => {
    await decemberWithHeldCredit();
    vi.setSystemTime(new Date("2027-01-04T14:00:00Z"));
    const noBank = vendors.map((v) => (v.id === "riteway" ? { ...v, bankName: "", accountMasked: "" } : v));
    const svc = createMarketService(localStore, { properties, vendors: noBank, products }, mockProcessor);
    await expect(svc.approvePaymentRun("saba-rock", "2026-12", { who: "Kim" })).rejects.toThrow("RiteWay has no bank details yet");
  });

  it("trial (15/12): bank details on hold, so pay day approves without a vendor's bank", async () => {
    await decemberWithHeldCredit();
    vi.setSystemTime(new Date("2027-01-04T14:00:00Z"));
    const noBank = vendors.map((v) => (v.id === "riteway" ? { ...v, bankName: "", accountMasked: "" } : v));
    const svc = createMarketService(localStore, { properties, vendors: noBank, products }, mockProcessor);
    paySettings.bankDetailsRequired = false;
    try {
      const run = await svc.approvePaymentRun("saba-rock", "2026-12", { who: "Kim" });
      expect(run.lines.some((l) => l.vendorId === "riteway")).toBe(true);
    } finally {
      paySettings.bankDetailsRequired = true;
    }
  });

  it("a paused or still-setting-up kitchen can't send orders (round 3)", async () => {
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
    const cart = { propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }], notes: {} };
    for (const hold of ["paused", "pending"] as const) {
      const held = properties.map((p) => (p.id === "saba-rock" ? { ...p, hold } : p));
      const svc = createMarketService(localStore, { properties: held, vendors, products }, mockProcessor);
      await expect(svc.placeOrder(cart, "Chef")).rejects.toThrow(hold === "paused" ? "paused for new orders" : "still being set up");
      expect((await svc.listProperties()).some((p) => p.id === "saba-rock")).toBe(true); // still listed: deliveries and pay day carry on
    }
  });

  it("approved after pay day: the bank file carries the approval day, never a past date (round 4)", async () => {
    await decemberWithHeldCredit();
    vi.setSystemTime(new Date("2027-01-08T14:00:00Z")); // Friday 08/01, after Saba Rock's pay day
    const run = await mockRepo.approvePaymentRun("saba-rock", "2026-12", { who: "Kim" });
    expect(run.payDate).toBe("2027-01-08");
  });

  it("approve once → bank file → sent → each vendor marks received", async () => {
    await decemberWithHeldCredit();
    vi.setSystemTime(new Date("2027-01-04T14:00:00Z"));
    const run = await mockRepo.approvePaymentRun("saba-rock", "2026-12", { who: "Kim, accounts" });
    expect(run.total).toBe(205);
    expect(run.lines.find((l) => l.vendorId === "gourmet-foods")!.held).toEqual([{ creditId: expect.any(String), amount: 89 }]);
    await expect(mockRepo.approvePaymentRun("saba-rock", "2026-12", { who: "x" })).rejects.toThrow(/already approved/);
    const csv = bankFileCsv(run, saba, vendors);
    expect(csv.split("\n")[1]).toMatch(/^"(RiteWay|Gourmet Foods)","[^"]+","XXXX \d{4}","\d+\.\d\d","Saba Rock December 2026 MarketBVI PR-saba-rock-2026-12","2027-01-04"$/);
    await expect(mockRepo.markReceived("riteway", run.id, { who: "RW" })).rejects.toThrow(/hasn't paid this yet/);
    await mockRepo.markRunSent("saba-rock", run.id, { who: "Kim, accounts" });
    await mockRepo.markReceived("riteway", run.id, { who: "RW" });
    await mockRepo.markReceived("gourmet-foods", run.id, { who: "GF" });
    const [r] = await mockRepo.listPaymentRuns("saba-rock");
    expect(runStatus(saba, "2026-12", r, "2027-01-06")).toBe("paid");
    const forRw = await mockRepo.listPaymentRunsForVendor("riteway");
    expect(forRw[0].lines.map((l) => l.vendorId)).toEqual(["riteway"]); // never another vendor's line
  });

  it("a held credit the order desk rejects is paid on the next month's statement", async () => {
    const { gf } = await decemberWithHeldCredit();
    vi.setSystemTime(new Date("2027-01-04T14:00:00Z"));
    await mockRepo.approvePaymentRun("saba-rock", "2026-12", { who: "Kim" });
    await mockRepo.decideCredit(gf.id, gf.credits[0].id, "rejected", desk);
    const st = statementFor(saba, "gourmet-foods", "2027-01", await mockRepo.listAllVendorOrders(), await mockRepo.listPaymentRuns("saba-rock"));
    expect(st.released).toEqual([expect.objectContaining({ amount: 89, from: "2026-12" })]);
    expect(st.toPay).toBe(89);
  });
});

