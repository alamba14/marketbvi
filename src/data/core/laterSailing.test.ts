import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMarketService } from "./service";
import { mockProcessor } from "../mock/cardProcessor";
import { localStore, mockRepo } from "../mock/mockRepo";
import { products, properties, vendors } from "../mock/seed";
import { confirmScreenStart } from "../../domain/confirm";
import { alertsDue } from "../../domain/alerts";

// Founder 30/12: Gourmet Foods missed the 10:40 with The Mangrove's order; it chooses the 1:30 or the 4:30 itself.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());
beforeEach(async () => {
  await mockRepo.resetDemo();
});

async function confirmed() {
  const svc = createMarketService(localStore, { properties, vendors, products }, mockProcessor);
  vi.setSystemTime(new Date("2026-12-17T13:00:00Z"));
  const { vendorOrders } = await svc.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-21", lines: [{ productId: "rw-limes", qty: 4 }], notes: {} }, "Chef");
  const vo = vendorOrders[0];
  vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
  await svc.confirmVendorOrder(vo.vendorId, vo.id, confirmScreenStart(vo), { who: "Chris" });
  return { svc, vo };
}

describe("a vendor that missed the 10:40 chooses a later sailing", () => {
  it("11:00: the 1:30 → new drop time and arrival, in the kitchen's history; 'not dropped' checks the new time", async () => {
    const { svc, vo } = await confirmed();
    vi.setSystemTime(new Date("2026-12-21T15:00:00Z")); // Monday 11:00 Tortola
    const moved = await svc.chooseLaterSailing(vo.vendorId, vo.id, "backupRoadTown", { who: "Chris" });
    expect([moved.shipment.sailing, moved.shipment.dropBy, moved.shipment.eta]).toEqual(["13:30", "13:00", "14:35"]);
    const { order } = (await svc.getOrder("saba-rock", vo.orderId))!;
    expect(order.events.at(-1)?.text).toContain("now on Speedy's 1:30 pm from Road Town");
    expect(order.events.at(-1)?.who).toBe("Chris");
    const db = await localStore.load();
    const late = alertsDue({ now: new Date("2026-12-21T17:05:00Z"), ...db, properties, vendors }, new Set()).filter((a) => a.kind === "not_dropped");
    expect(late.length).toBeGreaterThan(0); // 1:05 pm, the new drop time passed
  });

  it("the 1:30 until it sails, then the 4:30 until it sails; never another day", async () => {
    const { svc, vo } = await confirmed();
    vi.setSystemTime(new Date("2026-12-21T17:29:00Z")); // 1:29 pm: Speedy's still takes the boxes for the 1:30 (30/12)
    await svc.chooseLaterSailing(vo.vendorId, vo.id, "backupRoadTown", { who: "Chris" });
    vi.setSystemTime(new Date("2026-12-21T17:31:00Z")); // 1:31 pm: the 1:30 has left
    await expect(svc.chooseLaterSailing(vo.vendorId, vo.id, "backupRoadTown", { who: "Chris" })).rejects.toThrow();
    const m = await svc.chooseLaterSailing(vo.vendorId, vo.id, "lateRoadTown", { who: "Chris" });
    expect([m.shipment.sailing, m.shipment.dropBy, m.shipment.eta]).toEqual(["16:30", "16:00", "17:35"]);
    vi.setSystemTime(new Date("2026-12-21T20:31:00Z")); // 4:31 pm: the 4:30 has left
    await expect(svc.chooseLaterSailing(vo.vendorId, vo.id, "lateRoadTown", { who: "Chris" })).rejects.toThrow();
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z")); // the day before
    await expect(svc.chooseLaterSailing(vo.vendorId, vo.id, "lateRoadTown", { who: "Chris" })).rejects.toThrow("delivery day");
  });
});

describe("trial rehearsal 02/01: later sailing end to end", () => {
  it("works through the server handler (called unbound: no `this`)", async () => {
    const { svc, vo } = await confirmed();
    const { handle } = await import("../../server/handler");
    vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
    const ctx = { userId: "u1", name: "Chris", memberships: [{ role: "vendor_admin", vendorId: vo.vendorId, propertyId: null }] } as never;
    const moved = (await handle(svc, ctx, "chooseLaterSailing", [vo.vendorId, vo.id, "backupRoadTown", { who: "x" }])) as { shipment: { sailing: string } };
    expect(moved.shipment.sailing).toBe("13:30");
  });

  it("a vendor can't drop on a sailing that has left, unless recording late; driver, kitchen and desk are told of the move", async () => {
    const { svc, vo } = await confirmed();
    vi.setSystemTime(new Date("2026-12-21T16:10:00Z")); // 12:10: the 10:40 has left
    const drop = (late?: boolean) => svc.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 1, ...(late ? { lateRecord: true } : {}) }], { who: "Chris" }, { vendorId: vo.vendorId });
    await expect(drop()).rejects.toThrow("has left");
    await svc.chooseLaterSailing(vo.vendorId, vo.id, "backupRoadTown", { who: "Chris" });
    const db = await localStore.load();
    const a = alertsDue({ now: new Date(), ...db, properties, vendors }, new Set()).filter((x) => x.kind === "sailing_changed");
    expect(a.map((x) => x.to.kind).sort()).toEqual(["drivers", "property", "team"]);
    expect(a.find((x) => x.to.kind === "drivers")!.text).toContain("1:30 pm → Spanish Town ~2:05 pm → Gun Creek ~2:35 pm");
    await expect(drop()).resolves.toBeDefined(); // now on the 1:30, which hasn't left
  });

  it("recording late on the left sailing is allowed when the vendor says so", async () => {
    const { svc, vo } = await confirmed();
    vi.setSystemTime(new Date("2026-12-21T15:10:00Z")); // 11:10, boxes went on the 10:40
    await expect(svc.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 1, lateRecord: true }], { who: "Chris" }, { vendorId: vo.vendorId })).resolves.toBeDefined();
  });
});
