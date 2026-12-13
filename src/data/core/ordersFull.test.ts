// listOrdersFull = listOrders + getOrder for each, in one call (13/12: one request instead of one per order).
import { describe, expect, it } from "vitest";
import { mockProcessor } from "../mock/cardProcessor";
import { products, properties, vendors } from "../mock/seed";
import { createMarketService } from "./service";
import type { DB } from "./store";

const o = (id: string, propertyId: string) => ({ id, propertyId, requestedDate: "2026-12-20", events: [], vendorOrderIds: [] }) as unknown as DB["orders"][number];
const vo = (id: string, orderId: string) => ({ id, orderId }) as unknown as DB["vendorOrders"][number];

describe("listOrdersFull", () => {
  it("matches listOrders and getOrder for every order, and only this kitchen's", async () => {
    const db: DB = {
      nextOrderNo: 1, problems: [], cards: {}, cardCharges: [], payRuns: [],
      orders: [o("MB-2", "a"), o("MB-1", "a"), o("MB-3", "b")],
      vendorOrders: [vo("v1", "MB-1"), vo("v2", "MB-1"), vo("v3", "MB-2"), vo("v4", "MB-3")],
    };
    const svc = createMarketService({ load: async () => db, commit: async () => {}, nextOrderNo: async () => 1 }, { properties, vendors, products }, mockProcessor);
    const full = await svc.listOrdersFull("a");
    const old = await Promise.all((await svc.listOrders("a")).map((x) => svc.getOrder("a", x.id)));
    expect(full).toEqual(old);
    expect(full.map((f) => f.vendorOrders.map((v) => v.id))).toEqual([["v3"], ["v1", "v2"]]);
  });
});
