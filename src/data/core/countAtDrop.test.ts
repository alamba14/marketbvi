import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMarketService } from "./service";
import { mockProcessor } from "../mock/cardProcessor";
import { localStore, mockRepo } from "../mock/mockRepo";
import { products, properties, vendors } from "../mock/seed";
import { confirmScreenStart, validateConfirmation } from "../../domain/confirm";
import { alertsDue } from "../../domain/alerts";
import { canDrop, nextStage, nothingToDeliver } from "../../domain/delivery";

// Founder 29/12: Gourmet Foods confirms by 1 pm but packs the next morning, so it can't know the boxes yet.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());
beforeEach(async () => {
  await mockRepo.resetDemo();
});

const rw = vendors.find((v) => v.id === "riteway")!;

describe("vendors can count the boxes when they pack", () => {
  it("confirm without a count → no charge yet → the drop count is the packed count, no mismatch → charged on it", async () => {
    const svc = createMarketService(localStore, { properties, vendors, products }, mockProcessor);
    vi.setSystemTime(new Date("2026-12-17T13:00:00Z"));
    const { vendorOrders } = await svc.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-21", lines: [{ productId: "rw-limes", qty: 4 }], notes: {} }, "Chef");
    const vo = vendorOrders[0];
    const start = confirmScreenStart(vo);
    expect(start.boxesPacked).toBeNull(); // the screen starts on "I'll count when I pack"
    expect(validateConfirmation(vo, start, rw)).toEqual([]);

    vi.setSystemTime(new Date("2026-12-18T16:00:00Z")); // Friday noon
    const confirmed = await svc.confirmVendorOrder(vo.vendorId, vo.id, start, { who: "Chris" });
    expect([confirmed.status, confirmed.boxesPacked]).toEqual(["confirmed", null]);
    // Not counted is not "nothing to deliver" (29/12: the driver's screen said "All handed over" before the drop).
    expect([nothingToDeliver(confirmed), nextStage(confirmed), canDrop(confirmed)]).toEqual([false, "dropped", true]);
    await svc.runDueJobs(new Date("2026-12-18T19:30:00Z"));
    expect((await svc.listCardCharges("saba-rock")).filter((c) => c.orderId === vo.orderId)).toEqual([]);

    // The driver's morning text says "about" the estimate, never "0 boxes" (29/12).
    expect(confirmed.shipment.route).toBe("speedys_gun_creek");
    const [run] = alertsDue({ now: new Date("2026-12-21T11:00:00Z"), ...(await localStore.load()), properties, vendors }, new Set()).filter((a) => a.kind === "driver_run");
    expect(run.text).toContain(`about ${confirmed.shipment.estBoxes} box`);
    expect(run.text).not.toMatch(/\b0 boxes/);

    // The history says it, never "null boxes packed" (QA 29/12).
    const hist = (await svc.getOrder("saba-rock", vo.orderId))!.order.events.map((e) => e.text).join(" | ");
    expect(hist).toContain("boxes counted when packing");
    expect(hist).not.toContain("null");

    vi.setSystemTime(new Date("2026-12-21T13:30:00Z")); // Monday 9:30, at Speedy's
    await expect(
      svc.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 0, receiver: "Speedy's" }], { who: "Chris" }, { vendorId: vo.vendorId }),
    ).rejects.toThrow("Count the boxes");
    await svc.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 3, heavy: 1, receiver: "Speedy's", photo: "data:image/jpeg;base64,AAAA" }], { who: "Chris" }, { vendorId: vo.vendorId });
    const { order, vendorOrders: after } = (await svc.getOrder("saba-rock", vo.orderId))!;
    const dropped = after.find((v) => v.id === vo.id)!;
    expect([dropped.boxesPacked, dropped.heavyBoxesPacked]).toEqual([3, 1]); // heavy as the vendor counted it
    expect(order.events.some((e) => / packed 3 boxes$/.test(e.text))).toBe(true);
    expect((await svc.listProblems()).filter((p) => p.vendorOrderId === vo.id)).toEqual([]);

    await svc.runDueJobs(new Date("2026-12-21T13:35:00Z"));
    const [charge] = (await svc.listCardCharges("saba-rock")).filter((c) => c.orderId === vo.orderId);
    expect(charge).toBeTruthy();
    expect(order.estimatedCharges.length).toBe(1);
  });

  it("a vendor that knows the count can still enter it; nothing to send needs no count", async () => {
    const svc = createMarketService(localStore, { properties, vendors, products }, mockProcessor);
    vi.setSystemTime(new Date("2026-12-17T13:00:00Z"));
    const { vendorOrders } = await svc.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-21", lines: [{ productId: "rw-limes", qty: 4 }], notes: {} }, "Chef");
    const vo = vendorOrders[0];
    const start = confirmScreenStart(vo);
    expect(validateConfirmation(vo, { ...start, boxesPacked: 2, heavyBoxesPacked: 0 }, rw)).toEqual([]);
    expect(validateConfirmation(vo, { ...start, boxesPacked: 0, heavyBoxesPacked: 0 }, rw)).toContain("How many boxes did you pack?");
    const none = { ...start, lines: Object.fromEntries(Object.entries(start.lines).map(([k, l]) => [k, { ...l, qtyConfirmed: 0 }])) };
    vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
    const r = await svc.confirmVendorOrder(vo.vendorId, vo.id, none, { who: "Chris" });
    expect(r.boxesPacked).toBe(0);
  });
});
