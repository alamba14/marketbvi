import { describe, expect, it } from "vitest";
import { planOrder } from "./planner";
import { arrivedAt, chain, dropPlace, nextStage, readyToCheckIn, stagesFor } from "./delivery";
import { properties, products, vendors } from "../data/mock/seed";
import type { Vendor, VendorOrder } from "./types";

// Vendors that deliver on Virgin Gorda themselves (Supa Valu, RTW): no ferry, no MarketBVI car (founder 11/12).
const base = vendors.find((v) => v.id === "riteway")!;
const rtw: Vendor = { ...base, id: "rtw", name: "RTW", dropPoints: ["vendor_virgin_gorda"], deliveryDays: [3, 5], ownDeliveryEta: "13:30" };
const item = products.find((p) => p.vendorId === "riteway")!;
const rtwItem = { ...item, id: "rtw-1", vendorId: "rtw" };
const saba = properties.find((p) => p.id === "saba-rock")!;
const littleDix = properties.find((p) => p.deliveryPoint === "spanish_town_collect")!;

describe("vendor delivers on Virgin Gorda", () => {
  it("arrives at Gun Creek at its own time, with no freight and no Gun Creek charge", () => {
    const plan = planOrder({ property: saba, vendors: [rtw], products: [rtwItem], lines: [{ productId: "rtw-1", qty: 20 }], requestedDate: "2026-12-02" });
    expect(plan.shipments[0]).toMatchObject({ route: "vendor_delivers", dropPoint: "vendor_virgin_gorda", arrivesAt: "Gun Creek", eta: "13:30", sailing: null, excluded: false });
    expect(plan.charges[0].charges).toMatchObject({ gunCreek: 0, freight: 0 });
  });

  it("keeps its own delivery days: asked for Tuesday, it comes Wednesday", () => {
    const plan = planOrder({ property: saba, vendors: [rtw], products: [rtwItem], lines: [{ productId: "rtw-1", qty: 2 }], requestedDate: "2026-12-01" });
    expect(plan.shipments[0].deliveryDate).toBe("2026-12-02");
  });

  it("Valley kitchens get it at their door", () => {
    const plan = planOrder({ property: littleDix, vendors: [rtw], products: [rtwItem], lines: [{ productId: "rtw-1", qty: 2 }], requestedDate: "2026-12-02" });
    expect(plan.shipments[0]).toMatchObject({ route: "vendor_delivers", arrivesAt: "your door" });
  });

  it("box chain: packed → delivered by the vendor → checked in", () => {
    const plan = planOrder({ property: saba, vendors: [rtw], products: [rtwItem], lines: [{ productId: "rtw-1", qty: 2 }], requestedDate: "2026-12-02" });
    const vo = { id: "v1", status: "confirmed", boxesPacked: 2, checkpoints: [], lines: [], checkIn: null, shipment: plan.shipments[0] } as unknown as VendorOrder;
    expect(stagesFor("vendor_delivers")).toEqual(["packed", "dropped", "checked_in"]);
    expect(dropPlace(vo)).toBe("Gun Creek (to the kitchen's boat)");
    expect(nextStage(vo)).toBe("dropped");
    expect(arrivedAt(vo)).toBeNull();
    const done = { ...vo, status: "dropped", checkpoints: [{ stage: "dropped", count: 2, at: "2026-12-02T17:40:00Z", by: "RTW" }] } as unknown as VendorOrder;
    expect(readyToCheckIn(done)).toBe(true);
    expect(arrivedAt(done)!.toISOString()).toBe("2026-12-02T17:40:00.000Z");
    expect(chain(done).map((s) => s.short)).toEqual(["Packed", "Delivered", "Kitchen"]);
  });
});
