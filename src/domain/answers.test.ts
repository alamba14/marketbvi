import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockRepo } from "../data/mock/mockRepo";
import { properties, products, vendors } from "../data/mock/seed";
import { answerDeadline, answerLine, applyNineThirtyRule, choicesFor, elsewhereOptions, finalGoods, nineThirtyDue, orderPendingCount, pendingCount } from "./answers";
import { draftConfirmation } from "./confirm";
import type { VendorOrder } from "./types";
import { answerSettings } from "./settings";

// "Find elsewhere" is off for the pilot (founder, 8/12) but kept for later: these tests switch it on.
answerSettings.findElsewhere = true;
afterAll(() => {
  answerSettings.findElsewhere = false;
});

const actor = { who: "Chef Marco" };
const saba = properties.find((p) => p.id === "saba-rock")!;

// Saba Rock, Monday 30/11: Gourmet Foods mahi ×2 + lamb 6 lb; French Deli croissants ×3
let gf: VendorOrder;
let orderId: string;

async function confirmGfWithChanges() {
  const input = draftConfirmation(gf);
  const [mahi, lamb] = gf.lines;
  input.lines[mahi.id] = { qtyConfirmed: 1, change: null }; // short 1 of 2
  input.lines[lamb.id] = { qtyConfirmed: 6, change: { kind: "price", newPrice: 19.75 } }; // rise
  input.newDayOffer = null;
  gf = await mockRepo.confirmVendorOrder("gourmet-foods", gf.id, input, { who: "GF" });
}

// Orders are placed on Thursday 26/11 midday, before every cutoff used here.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

beforeEach(async () => {
  vi.setSystemTime(new Date("2026-11-26T16:00:00Z"));
  await mockRepo.resetDemo();
  const r = await mockRepo.placeOrder(
    { propertyId: "saba-rock", deliveryDate: "2026-11-30", lines: [{ productId: "gf-mahi-frozen", qty: 2 }, { productId: "gf-lamb", qty: 6 }, { productId: "fd-croissant", qty: 3 }], notes: {} },
    "Chef Marco",
  );
  orderId = r.order.id;
  gf = r.vendorOrders.find((v) => v.vendorId === "gourmet-foods")!;
  await confirmGfWithChanges();
});

describe("choices and the no-answer rule", () => {
  it("offers the brief's two answers per change", () => {
    expect(choicesFor({ kind: "short" }).map((c) => c.label)).toEqual(["Find elsewhere", "That's fine"]);
    expect(choicesFor({ kind: "short" }, { findElsewhere: false }).map((c) => c.label)).toEqual(["That's fine"]); // the pilot
    expect(choicesFor({ kind: "swap", productId: "x", qty: 1 } as never, { findElsewhere: false }).map((c) => c.label)).toEqual(["Accept swap", "Decline"]);
    expect(choicesFor({ kind: "price", newPrice: 1 }).map((c) => c.label)).toEqual(["Accept price", "Don't send it"]);
  });

  it("no-answer rule: shorts fine, price rise not sent; goods drop accordingly", () => {
    expect(pendingCount(gf)).toBe(2);
    const after = applyNineThirtyRule(gf, "rule", "2026-11-30T01:31:00Z");
    expect(pendingCount(after)).toBe(0);
    expect(after.lines.map((l) => l.answer?.choice)).toEqual(["fine", "dont_send"]);
    expect(finalGoods(after)).toBe(89); // 1 case mahi; lamb not sent
  });

  it("price drops are accepted by the rule; swaps declined", () => {
    const vo: VendorOrder = {
      ...gf,
      lines: [
        { ...gf.lines[0], change: { kind: "swap", productId: "gf-shrimp", name: "Shrimp", pack: "Case", unit: "case", qty: 1, price: 145 }, qtyConfirmed: 0, answer: null },
        { ...gf.lines[1], change: { kind: "price", newPrice: 17 }, answer: null },
      ],
    };
    const after = applyNineThirtyRule(vo, "rule", "x");
    expect(after.lines.map((l) => l.answer?.choice)).toEqual(["decline", "accept"]);
  });

  it("is due only after 3 pm on the order day — Friday for a Monday delivery", () => {
    // 3 pm Fri 27/11 Tortola = 19:00 UTC
    expect(nineThirtyDue(gf, new Date("2026-11-27T18:59:00Z"))).toBe(false);
    expect(nineThirtyDue(gf, new Date("2026-11-27T19:00:00Z"))).toBe(true);
  });

  it("rejects an answer that doesn't fit the change", () => {
    expect(() => answerLine(gf, gf.lines[0].id, { choice: "accept", by: "x", at: "x" })).toThrow();
  });
});

describe("repo: chef answers", () => {
  it("answers update goods, charges and the thread", async () => {
    await mockRepo.answerChange("saba-rock", gf.id, { lineId: gf.lines[1].id, choice: "dont_send" }, actor);
    await mockRepo.answerChange("saba-rock", gf.id, { lineId: gf.lines[0].id, choice: "fine" }, actor);
    const got = (await mockRepo.getOrder("saba-rock", orderId))!;
    expect(orderPendingCount(got.vendorOrders)).toBe(0);
    const day = got.order.estimatedCharges[0].charges;
    expect(day.goods).toBe(89 + 90); // 1 mahi + croissants
    expect(got.order.events.at(-1)!.text).toMatch(/That's fine|that's fine/);
  });

  it("find elsewhere adds the missing quantity at another vendor, which must confirm", async () => {
    const opts = elsewhereOptions(gf.lines[0], gf, saba, vendors, products);
    expect(opts[0].product.id).toBe("rw-mahi"); // RiteWay fresh mahi
    expect(opts[0].sameUnit).toBe(false); // case vs lb → chef sets the quantity
    await mockRepo.answerChange("saba-rock", gf.id, { lineId: gf.lines[0].id, choice: "find_elsewhere", productId: "rw-mahi", qty: 10 }, actor);
    const got = (await mockRepo.getOrder("saba-rock", orderId))!;
    const rw = got.vendorOrders.find((v) => v.vendorId === "riteway")!;
    expect(rw.status).toBe("sent");
    expect(rw.lines[0]).toMatchObject({ productId: "rw-mahi", qtyOrdered: 10, addedFor: gf.lines[0].id });
    expect(got.order.status).toBe("ordered"); // waiting for RiteWay again
    expect((await mockRepo.listVendorOrders("riteway")).length).toBe(1);
  });

  it("find elsewhere must meet the other vendor's minimum, counting what's already ordered there", async () => {
    const { elsewhereMinimumShortfall } = await import("./answers");
    const tico = vendors.find((v) => v.id === "tico")!; // min $150
    const carib = products.find((p) => p.id === "ti-carib")!; // $38
    expect(elsewhereMinimumShortfall(tico, carib, 2)).toBe(74);
    const existing = { ...gf, vendorId: "tico", status: "sent" as const, lines: [{ ...gf.lines[0], qtyOrdered: 3, price: 38, qtyConfirmed: null, change: null }] }; // $114 already
    expect(elsewhereMinimumShortfall(tico, carib, 1, existing)).toBe(0); // 114 + 38 = 152
    // RiteWay has no minimum: the mahi top-up goes through
    const rw = vendors.find((v) => v.id === "riteway")!;
    expect(elsewhereMinimumShortfall(rw, products.find((p) => p.id === "rw-mahi")!, 1)).toBe(0);
  });

  it("the repo refuses a top-up below the other vendor's minimum", async () => {
    // TICO (minimum $150) has nothing on this order yet: 1 case of Carib ($38) is $112 short
    await expect(
      mockRepo.answerChange("saba-rock", gf.id, { lineId: gf.lines[0].id, choice: "find_elsewhere", productId: "ti-carib", qty: 1 }, actor),
    ).rejects.toThrow(/minimum is \$150\.00 — add \$112\.00 more/);
  });

  it("orders can't be placed after the cutoff", async () => {
    vi.setSystemTime(new Date("2026-11-27T18:30:00Z")); // Fri 2:30 pm → Monday closed, late window too
    await expect(
      mockRepo.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-11-30", lines: [{ productId: "rw-limes", qty: 1 }], notes: {} }, "Chef"),
    ).rejects.toThrow(/have closed/);
  });

  it("removing a vendor after a new-day offer drops it from charges", async () => {
    const fd = (await mockRepo.listVendorOrders("french-deli"))[0];
    const input = draftConfirmation(fd);
    input.newDayOffer = "2026-12-01";
    await mockRepo.confirmVendorOrder("french-deli", fd.id, input, { who: "FD" });
    await mockRepo.answerChange("saba-rock", fd.id, { day: true, choice: "remove" }, actor);
    const got = (await mockRepo.getOrder("saba-rock", orderId))!;
    expect(got.vendorOrders.find((v) => v.id === fd.id)!.status).toBe("removed");
    expect(got.order.estimatedCharges.flatMap((d) => d.charges.goods)).not.toContain(90);
  });

  it("runDueJobs applies the no-answer rule after the deadline only", async () => {
    expect(await mockRepo.runDueJobs(new Date("2026-11-27T18:30:00Z"))).toBe(0);
    expect(await mockRepo.runDueJobs(new Date("2026-11-27T19:01:00Z"))).toBeGreaterThanOrEqual(1);
    const got = (await mockRepo.getOrder("saba-rock", orderId))!;
    expect(got.order.events.some((e) => e.who === "MarketBVI · 3 pm rule")).toBe(true);
    expect(orderPendingCount(got.vendorOrders)).toBe(0);
  });

  it("a vendor changing its confirmation clears the chef's answer for that line", async () => {
    await mockRepo.answerChange("saba-rock", gf.id, { lineId: gf.lines[1].id, choice: "accept" }, actor);
    const cur = (await mockRepo.getVendorOrder("gourmet-foods", gf.id))!;
    const input = draftConfirmation(cur);
    input.lines[cur.lines[1].id] = { qtyConfirmed: 6, change: { kind: "price", newPrice: 21 } };
    const next = await mockRepo.confirmVendorOrder("gourmet-foods", gf.id, input, { who: "GF" });
    expect(next.lines[1].answer).toBeNull();
    expect(pendingCount(next)).toBe(2);
  });
});

describe("late confirmation still gets an answer window (round 4)", () => {
  it("3 pm on the order day, or an hour after a late confirmation", () => {
    const vo = { shipment: { deliveryDate: "2026-12-08" }, confirmedAt: "2026-12-07T16:00:00Z" } as unknown as VendorOrder; // 12 pm: on time
    expect(answerDeadline(vo).toISOString()).toBe("2026-12-07T19:00:00.000Z"); // Mon 3 pm Tortola
    const late = { ...vo, confirmedAt: "2026-12-07T19:15:00Z" } as VendorOrder; // 3:15 pm
    expect(answerDeadline(late).toISOString()).toBe("2026-12-07T20:15:00.000Z"); // 4:15 pm
  });
});
