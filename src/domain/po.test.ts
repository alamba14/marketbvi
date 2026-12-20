import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMarketService } from "../data/core/service";
import { mockProcessor } from "../data/mock/cardProcessor";
import { localStore, mockRepo } from "../data/mock/mockRepo";
import { products, properties, vendors } from "../data/mock/seed";
import { draftConfirmation } from "./confirm";
import { checkPoSetup, poCsv, poDocument, poNumber, poNumbersFor } from "./po";
import { checkProperty, fromProperty } from "./setup";
import type { Property, VendorOrder } from "./types";

// Purchase orders (founder, 15/12): one number for the kitchen's accounts, the vendor and MarketBVI.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());
beforeEach(async () => {
  await mockRepo.resetDemo();
});

const saba = properties.find((p) => p.id === "saba-rock")!;
const series: Property = { ...saba, po: { mode: "series", prefix: "SBR-", start: 1042 } };
const chef: Property = { ...saba, po: { mode: "chef", prefix: "", start: 1 } };
const cart = { propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "gf-mahi-frozen", qty: 2 }], notes: {} };
const svc = (p: Property, vs = vendors) => createMarketService(localStore, { properties: properties.map((x) => (x.id === p.id ? p : x)), vendors: vs, products }, mockProcessor);

describe("PO numbers", () => {
  it("MarketBVI numbers: the vendor order id is the PO", async () => {
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
    const { vendorOrders } = await svc(saba).placeOrder(cart, "Chef");
    expect(vendorOrders.map(poNumber)).toEqual(vendorOrders.map((v) => v.id));
  });

  it("their own series: one number per vendor, counting on from the highest used", async () => {
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
    const first = await svc(series).placeOrder(cart, "Chef");
    expect(first.vendorOrders.map(poNumber)).toEqual(["SBR-1042", "SBR-1043"]);
    const second = await svc(series).placeOrder({ ...cart, lines: [{ productId: "rw-limes", qty: 1 }] }, "Chef");
    expect(second.vendorOrders.map(poNumber)).toEqual(["SBR-1044"]);
  });

  it("typed by the chef: required, with the vendor's code when more than one vendor", async () => {
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
    await expect(svc(chef).placeOrder(cart, "Chef")).rejects.toThrow("Add your PO number");
    const { vendorOrders } = await svc(chef).placeOrder({ ...cart, po: " 4471 " }, "Chef");
    expect(vendorOrders.map(poNumber)).toEqual(["4471-RW", "4471-GF"]);
    expect(poNumbersFor(chef, [{ id: "x", vendorShort: "MF" }], [], "4471")).toEqual(["4471"]);
  });

  it("setup: checks the prefix and number, MarketBVI by default", () => {
    expect(checkPoSetup(undefined).mode).toBe("marketbvi");
    expect(checkPoSetup({ mode: "series", prefix: "ikg-", start: 1042 })).toEqual({ mode: "series", prefix: "IKG-", start: 1042 });
    expect(() => checkPoSetup({ mode: "series", prefix: "", start: 1042 })).toThrow("prefix");
    expect(() => checkPoSetup({ mode: "series", prefix: "IKG-", start: 0 })).toThrow("whole number");
    expect(checkProperty({ ...fromProperty(saba, "active"), po: { mode: "series", prefix: "sbr-", start: 7 } }).po).toEqual({ mode: "series", prefix: "SBR-", start: 7 });
  });
});

describe("the purchase order", () => {
  it("vendor's codes, their customer number; confirmed quantities once the vendor confirms; CSV for accounts", async () => {
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
    const withAccount = vendors.map((v) => (v.id === "riteway" ? { ...v, customerNumbers: { "saba-rock": "SR-0042" } } : v));
    const { order, vendorOrders } = await svc(series, withAccount).placeOrder(cart, "Chef");
    const rw = vendorOrders.find((v) => v.vendorId === "riteway")!;
    const rwVendor = withAccount.find((v) => v.id === "riteway")!;
    const sent = poDocument(rw, series, rwVendor, products, order.placedAt);
    expect(sent).toMatchObject({ number: "SBR-1042", ref: rw.id, status: "Sent to vendor", account: "SR-0042", buyer: "Saba Rock", vendor: "RiteWay" });
    expect(sent.lines[0]).toMatchObject({ code: products.find((p) => p.id === "rw-limes")!.sku, qty: 2 });

    const input = draftConfirmation(rw);
    input.boxesPacked = 1;
    input.heavyBoxesPacked = 0;
    input.lines[rw.lines[0].id] = { qtyConfirmed: 1, change: null }; // one short
    await mockRepo.confirmVendorOrder("riteway", rw.id, input, { who: "RW" });
    const after = (await mockRepo.getVendorOrder("riteway", rw.id)) as VendorOrder;
    const confirmed = poDocument(after, series, rwVendor, products, order.placedAt);
    expect(confirmed.status).toBe("Confirmed by vendor");
    expect(confirmed.lines[0].qty).toBe(1);
    expect(confirmed.goods).toBe(confirmed.lines[0].total);

    const csv = poCsv(confirmed).split("\n");
    expect(csv[0]).toContain('"PO number","MarketBVI ref"');
    expect(csv[1]).toMatch(/^"SBR-1042","MB-\d+-RW","Confirmed by vendor",/);
  });
});

describe("order email (founder 20/12: Sea World copies JR and Nesta)", () => {
  it("opens the desk's mail app with the vendor, every copy, the PO and the lines", async () => {
    const { orderEmailLink } = await import("./po");
    const vo = {
      id: "MB-3024-MF", propertyId: "ikigai", note: "", shipment: { deliveryDate: "2026-12-22" },
      lines: [{ qtyOrdered: 2, unit: "case", name: "Salmon fillet", pack: "10 lb" }, { qtyOrdered: 0, unit: "lb", name: "Removed", pack: "" }],
    } as never;
    const url = orderEmailLink(vo, { name: "Sea World", orderEmail: "anthony@seaworldpr.com", orderCc: ["jr@seaworldpr.com", "nesta@seaworldpr.com"], customerNumbers: { ikigai: "B179" } }, "Ikigai", "Speedy's Road Town by 10:00", "1:00 pm Monday 21/12")!;
    expect(url.startsWith("mailto:anthony%40seaworldpr.com?cc=jr%40seaworldpr.com%2Cnesta%40seaworldpr.com&subject=")).toBe(true);
    const body = decodeURIComponent(url.split("body=")[1]);
    expect(body).toContain("PO MB-3024-MF for Ikigai");
    expect(body).toContain("your account B179");
    expect(body).toContain("2 cases  Salmon fillet (10 lb)");
    expect(body).not.toContain("Removed");
    expect(orderEmailLink(vo, { name: "X" }, "Ikigai", "", "")).toBeNull();
  });
});
