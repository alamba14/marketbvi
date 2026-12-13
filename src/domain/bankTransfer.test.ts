import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockRepo } from "../data/mock/mockRepo";
import { draftConfirmation } from "./confirm";
import { paySettings } from "./settings";
import { chargeToRow, rowToCharge } from "../data/supabase/rows";
import type { VendorOrder } from "./types";

// Trial without cards (founder 11/12): charges are worked out and recorded the same, as owed by bank transfer.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());
const desk = { who: "MarketBVI · Kay" };

async function placeAndConfirm() {
  vi.setSystemTime(new Date("2026-11-30T13:00:00Z")); // Mon 9 am
  const { order, vendorOrders } = await mockRepo.placeOrder(
    { propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "gf-mahi-frozen", qty: 2 }], notes: {} },
    "Chef",
  );
  for (const vo of vendorOrders as VendorOrder[]) {
    const input = draftConfirmation(vo);
    input.boxesPacked = 1;
    input.heavyBoxesPacked = 0;
    await mockRepo.confirmVendorOrder(vo.vendorId, vo.id, input, { who: vo.vendorId });
  }
  return order.id;
}

beforeEach(async () => {
  await mockRepo.resetDemo();
});

describe("trial: MarketBVI charges by bank transfer", () => {
  it("is the trial setting", () => {
    expect(paySettings.collectBy).toBe("bank_transfer");
  });

  it("records the charge as owed when every vendor confirms — nothing goes on a card", async () => {
    const orderId = await placeAndConfirm();
    const [c] = await mockRepo.listCardCharges("saba-rock");
    expect(c).toMatchObject({ kind: "order", orderId, status: "owed", card: "Bank transfer", attempts: 1 });
    expect(c.processorRef).toBeUndefined();
    expect(c.amount).toBeGreaterThan(0);
    const order = (await mockRepo.getOrder("saba-rock", orderId))!.order;
    expect(order.events.at(-1)!.text).toMatch(/recorded for Tuesday 01\/12, to pay MarketBVI by bank transfer/);
  });

  it("the order desk marks it paid with the transfer reference", async () => {
    const orderId = await placeAndConfirm();
    const [c] = await mockRepo.listCardCharges("saba-rock");
    await expect(mockRepo.markChargesPaid([c.id], "  ", desk)).rejects.toThrow(/reference/);
    expect(await mockRepo.markChargesPaid([c.id], "FB-20261205-77", desk)).toBe(1);
    const [paid] = await mockRepo.listCardCharges("saba-rock");
    expect(paid).toMatchObject({ status: "paid", paidRef: "FB-20261205-77", paidBy: "MarketBVI · Kay" });
    await expect(mockRepo.markChargesPaid([c.id], "again", desk)).rejects.toThrow(/isn't waiting/);
    const order = (await mockRepo.getOrder("saba-rock", orderId))!.order;
    expect(order.events.at(-1)!.text).toMatch(/Bank transfer FB-20261205-77 received/);
  });

  it("keeps the paid fields in the database row", () => {
    const c = { id: "CC-1", propertyId: "p", kind: "order" as const, service: 1, gunCreek: 0, freight: 0, cardFee: 0, amount: 1, status: "paid" as const, attempts: 1, lastAttemptAt: "2026-12-01T12:00:00.000Z", card: "Bank transfer", paidAt: "2026-12-05T12:00:00.000Z", paidRef: "R1", paidBy: "MarketBVI · Kay" };
    expect(rowToCharge(chargeToRow(c))).toMatchObject({ status: "paid", paidAt: c.paidAt, paidRef: "R1", paidBy: "MarketBVI · Kay" });
  });
});
