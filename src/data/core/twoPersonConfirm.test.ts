import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMarketService } from "./service";
import { mockProcessor } from "../mock/cardProcessor";
import { localStore, mockRepo } from "../mock/mockRepo";
import { products, properties, vendors } from "../mock/seed";
import { confirmScreenStart, confirmStep, draftConfirmation } from "../../domain/confirm";
import { alertsDue } from "../../domain/alerts";
import type { Vendor } from "../../domain/types";

// Founder 20/12, Sea World: Tony and JR both sign off each order. One confirms (with an optional packing photo),
// a different person approves; only then does the kitchen see it confirmed.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());
beforeEach(async () => {
  await mockRepo.resetDemo();
});

const rw = vendors.find((v) => v.id === "riteway")!;
const twoStep: Vendor = { ...rw, twoPersonConfirm: true };

async function placed(vendor: Vendor) {
  const svc = createMarketService(localStore, { properties, vendors: vendors.map((v) => (v.id === vendor.id ? vendor : v)), products }, mockProcessor);
  vi.setSystemTime(new Date("2026-12-17T13:00:00Z")); // Thursday 9 am, for Monday 21/12 (order day Friday)
  const { vendorOrders } = await svc.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-21", lines: [{ productId: "rw-limes", qty: 4 }], notes: {} }, "Chef");
  const vo = vendorOrders[0];
  const c = { ...draftConfirmation(vo), boxesPacked: 2, heavyBoxesPacked: 0, packPhoto: "data:image/jpeg;base64,AAAA" };
  return { svc, vo, c };
}

describe("two people sign off (Sea World)", () => {
  it("the first sign-off waits; the kitchen still sees the order as not confirmed", async () => {
    const { svc, vo, c } = await placed(twoStep);
    const after = await svc.confirmVendorOrder(rw.id, vo.id, c, { who: "Tony" });
    expect(after.status).toBe("sent");
    expect(after.confirmedAt).toBeNull();
    expect(after.confirmDraft?.by).toBe("Tony");
    expect(after.packPhoto).toBe("data:image/jpeg;base64,AAAA");
    const { order } = (await svc.getOrder("saba-rock", vo.orderId))!;
    expect(order.events.at(-1)?.text).toMatch(/is checking the order: Tony counted it, a second person .* approves next/);
  });

  it("the same person again is still waiting; a different person approves it", async () => {
    const { svc, vo, c } = await placed(twoStep);
    await svc.confirmVendorOrder(rw.id, vo.id, c, { who: "Tony" });
    const again = await svc.confirmVendorOrder(rw.id, vo.id, c, { who: "Tony" });
    expect(again.confirmedAt).toBeNull();
    const done = await svc.confirmVendorOrder(rw.id, vo.id, { ...c, packPhoto: undefined }, { who: "JR" });
    expect(done.status).toBe("confirmed");
    expect(done.confirmedBy).toBe("Tony, approved by JR");
    expect(done.confirmDraft).toBeUndefined();
    expect(done.packPhoto).toBe("data:image/jpeg;base64,AAAA"); // the packer's photo stays
    const { order } = (await svc.getOrder("saba-rock", vo.orderId))!;
    expect(order.events.some((e) => /confirmed by Tony, approved by JR/.test(e.text))).toBe(true);
  });

  it("the second person's screen starts with what the first sent, boxes included, so it approves as it is", async () => {
    const { svc, vo, c } = await placed(twoStep);
    expect(confirmScreenStart(vo).boxesPacked).toBeNull(); // first confirmation: "I'll count when I pack" (29/12)
    const proposed = await svc.confirmVendorOrder(rw.id, vo.id, c, { who: "Tony" });
    const start = confirmScreenStart(proposed);
    expect(start.boxesPacked).toBe(2);
    expect(confirmStep(proposed, start, twoStep, "JR")).toBe("approve");
    const done = await svc.confirmVendorOrder(rw.id, vo.id, start, { who: "JR" });
    expect(done.confirmedBy).toBe("Tony, approved by JR");
  });

  it("the second person changing something sends it back for the first to approve", async () => {
    const { svc, vo, c } = await placed(twoStep);
    await svc.confirmVendorOrder(rw.id, vo.id, c, { who: "Tony" });
    const fewer = { ...c, boxesPacked: 1 };
    const back = await svc.confirmVendorOrder(rw.id, vo.id, fewer, { who: "JR" });
    expect(back.confirmedAt).toBeNull();
    expect(back.confirmDraft?.by).toBe("JR");
    const done = await svc.confirmVendorOrder(rw.id, vo.id, fewer, { who: "Tony" });
    expect(done.confirmedBy).toBe("JR, approved by Tony");
    expect(done.boxesPacked).toBe(1);
  });

  it("the order desk confirming for the vendor by phone needs no second sign-off; other vendors are unchanged", async () => {
    const { svc, vo, c } = await placed(twoStep);
    const desk = await svc.confirmVendorOrder(rw.id, vo.id, c, { who: "MarketBVI · Asis", onBehalfOf: rw.name });
    expect(desk.status).toBe("confirmed");
    expect(confirmStep(vo, c, rw, "Tony")).toBe("confirm");
  });

  it("the vendor's people get a WhatsApp to approve (with the already-approved reminder template)", async () => {
    const { svc, vo, c } = await placed(twoStep);
    const proposed = await svc.confirmVendorOrder(rw.id, vo.id, c, { who: "Tony" });
    const { order } = (await svc.getOrder("saba-rock", vo.orderId))!;
    const due = alertsDue({ now: new Date(), orders: [order], vendorOrders: [proposed], problems: [], payRuns: [], properties, vendors: [twoStep] }, new Set([`new_order:${vo.id}`]));
    const a = due.find((x) => x.keys.some((k) => k.startsWith("approve:")));
    expect(a?.kind).toBe("confirm_reminder");
    expect(a?.to).toEqual({ kind: "vendor", vendorId: rw.id, roles: expect.any(Array) });
    expect(a?.text).toMatch(/confirmed by Tony\. A second person at .* needs to approve it/);
  });
});

describe("the kitchen says no to everything a vendor changed (QA 25/12)", () => {
  it("nothing left to send: that vendor drops out of the order, so no empty box and no freight", async () => {
    const { svc, vo, c } = await placed(rw);
    const line = vo.lines[0];
    const change = { kind: "price" as const, newPrice: line.price * 2, reason: "Market price" };
    const input = { ...c, lines: { [line.id]: { qtyConfirmed: line.qtyOrdered, change } } };
    const confirmed = await svc.confirmVendorOrder(rw.id, vo.id, input, { who: "Office" });
    expect(confirmed.status).toBe("confirmed_with_changes");
    await svc.answerChange("saba-rock", vo.id, { lineId: line.id, choice: "dont_send" }, { who: "Chef" });
    const { order, vendorOrders } = (await svc.getOrder("saba-rock", vo.orderId))!;
    expect(vendorOrders.find((v) => v.id === vo.id)!.status).toBe("removed");
    expect(order.events.at(-1)?.text).toMatch(/nothing left to send, .* removed from this order/);
  });
});
