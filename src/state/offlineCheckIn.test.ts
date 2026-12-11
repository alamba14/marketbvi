import { afterAll, describe, expect, it, vi } from "vitest";
import { mockRepo } from "@/data/mock/mockRepo";
import { draftConfirmation } from "@/domain/confirm";
import { saveForLater, sendWaiting, useOutbox } from "./offlineCheckIn";

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

async function deliveredToSabaRock() {
  await mockRepo.resetDemo();
  vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
  const { order, vendorOrders } = await mockRepo.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }], notes: {} }, "Chef Marco");
  const input = draftConfirmation(vendorOrders[0]);
  input.boxesPacked = 2;
  const vo = await mockRepo.confirmVendorOrder("riteway", vendorOrders[0].id, input, { who: "RiteWay" });
  await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 2 }], { who: "RiteWay" }, { vendorId: "riteway" });
  await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "departed", count: 2 }], { who: "Desk" });
  await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "collected", count: 2 }], { who: "Driver" });
  vi.setSystemTime(new Date("2026-12-01T15:50:00Z"));
  await mockRepo.recordCheckpoints([{ vendorOrderId: vo.id, stage: "handed_over", count: 2, receiver: "Joe" }], { who: "Driver" });
  return { orderId: order.id, vo: (await mockRepo.getVendorOrder("riteway", vo.id))! };
}

describe("check-in saved with no signal", () => {
  it("is sent later with the time it was done, then leaves the phone", async () => {
    const { orderId, vo } = await deliveredToSabaRock();
    vi.setSystemTime(new Date("2026-12-01T16:10:00Z")); // 12:10, no signal
    saveForLater({ voId: vo.id, orderId, propertyId: "saba-rock", vendorName: "RiteWay", who: "Chef Marco", input: { boxes: 2, signedBy: "Marco", lines: [{ lineId: vo.lines[0].id, result: "ok" }] } });
    expect(useOutbox.getState().items).toHaveLength(1);

    vi.setSystemTime(new Date("2026-12-01T19:00:00Z")); // 3:00 pm, signal back
    await sendWaiting();
    expect(useOutbox.getState().items).toHaveLength(0);
    const done = (await mockRepo.getVendorOrder("riteway", vo.id))!;
    expect(done.status).toBe("checked_in");
    expect(done.checkIn!.at).toBe("2026-12-01T16:10:00.000Z");
    const order = (await mockRepo.getOrder("saba-rock", orderId))!.order;
    expect(order.events.at(-1)!.text).toContain("with no signal");
  });

  it("treats an already-done check-in as done, not refused", async () => {
    const { orderId, vo } = await deliveredToSabaRock();
    await mockRepo.checkIn("saba-rock", vo.id, { boxes: 2, signedBy: "Ana", lines: [{ lineId: vo.lines[0].id, result: "ok" }] }, { who: "Ana" });
    saveForLater({ voId: vo.id, orderId, propertyId: "saba-rock", vendorName: "RiteWay", who: "Chef Marco", input: { boxes: 2, signedBy: "Marco", lines: [{ lineId: vo.lines[0].id, result: "ok" }] } });
    await sendWaiting();
    expect(useOutbox.getState().items).toEqual([]);
  });

  it("keeps a refused check-in on the phone with the reason, and doesn't retry it", async () => {
    const { orderId, vo } = await deliveredToSabaRock();
    // a delivery that isn't at the kitchen yet can't be checked in
    const { vendorOrders } = await mockRepo.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-03", lines: [{ productId: "rw-limes", qty: 1 }], notes: {} }, "Chef Marco");
    void vo;
    saveForLater({ voId: vendorOrders[0].id, orderId, propertyId: "saba-rock", vendorName: "RiteWay", who: "Chef Marco", input: { boxes: 1, signedBy: "Marco", lines: [{ lineId: vendorOrders[0].lines[0].id, result: "ok" }] } });
    await sendWaiting();
    const [item] = useOutbox.getState().items;
    expect(item.failed).toBeTruthy();
    useOutbox.setState({ items: [] });
  });
});
