import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMarketService } from "./service";
import { mockProcessor } from "../mock/cardProcessor";
import { localStore, mockRepo } from "../mock/mockRepo";
import { products, properties, vendors } from "../mock/seed";
import { draftConfirmation } from "../../domain/confirm";
import type { Property, Vendor } from "../../domain/types";

// Founder 17/12: a test vendor's order can be marked dropped any time after confirming, so a rehearsal
// runs start to finish in one sitting. Real vendors still wait for the order day.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());
beforeEach(async () => {
  await mockRepo.resetDemo();
});

const kitchen: Property = { ...properties.find((p) => p.id === "saba-rock")!, id: "test-kitchen", name: "Test Kitchen", test: true };
const tv: Vendor = { ...vendors.find((v) => v.id === "riteway")!, id: "test-vendor", name: "Test Vendor", short: "TV", test: true };
const limes = { ...products.find((p) => p.id === "rw-limes")!, id: "tv-limes", vendorId: "test-vendor" };

async function placedAndConfirmed(vendor: Vendor, productId: string, propertyId: string, props: Property[], prods = products) {
  const svc = createMarketService(localStore, { properties: props, vendors: [...vendors, tv], products: prods }, mockProcessor);
  vi.setSystemTime(new Date("2026-12-17T13:00:00Z")); // Thursday 9 am, for Monday 21/12 (order day Friday)
  const { vendorOrders } = await svc.placeOrder({ propertyId, deliveryDate: "2026-12-21", lines: [{ productId, qty: 2 }], notes: {} }, "Chef");
  const vo = vendorOrders[0];
  const c = draftConfirmation(vo);
  c.boxesPacked = 1;
  c.heavyBoxesPacked = 0;
  await svc.confirmVendorOrder(vendor.id, vo.id, c, { who: vendor.name });
  return { svc, vo };
}

describe("rehearsal drop-off", () => {
  it("a test vendor's order is dropped days early", async () => {
    const { svc, vo } = await placedAndConfirmed(tv, "tv-limes", "test-kitchen", [...properties, kitchen], [...products, limes]);
    await expect(svc.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 1, receiver: "Speedy's clerk" }], { who: "Test Vendor" }, { vendorId: "test-vendor" })).resolves.toBeDefined();
  });
  it("a real vendor still waits for the order day", async () => {
    const rw = vendors.find((v) => v.id === "riteway")!;
    const { svc, vo } = await placedAndConfirmed(rw, "rw-limes", "saba-rock", properties);
    await expect(svc.recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count: 1, receiver: "Speedy's clerk" }], { who: "RiteWay" }, { vendorId: "riteway" })).rejects.toThrow("Too early");
  });
});
