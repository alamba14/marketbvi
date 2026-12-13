import { describe, expect, it } from "vitest";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { products, properties, vendors } from "@/data/mock/seed";
import { createMarketService } from "@/data/core/service";
import { pgStore } from "@/data/supabase/pgStore";
import { freshDb } from "@/data/supabase/testDb";
import { handle } from "./handler";
import { allowed, rules, type Ctx } from "./permissions";

const ctx = (role: Ctx["memberships"][number]["role"], scope: { propertyId?: string; vendorId?: string } = {}, name = "Someone"): Ctx => ({
  userId: "u", name, memberships: [{ role, propertyId: scope.propertyId ?? null, vendorId: scope.vendorId ?? null }],
});
const chef = ctx("chef", { propertyId: "saba-rock" }, "Chef Marco");
const accounts = ctx("accounts", { propertyId: "saba-rock" }, "Kim");
const receiver = ctx("receiver", { propertyId: "saba-rock" });
const bartender = ctx("bartender", { propertyId: "saba-rock" }, "Bar Leo");
const riteway = ctx("vendor_admin", { vendorId: "riteway" }, "RiteWay office");
const packer = ctx("vendor_staff", { vendorId: "riteway" });
const desk = ctx("order_desk", {}, "Kay");
const driver = ctx("driver", {}, "Leroy");

describe("permission table", () => {
  it("every MarketRepo method has a rule (TypeScript refuses to compile a missing one)", () => {
    expect(Object.keys(rules)).toContain("approvePaymentRun");
    expect(Object.values(rules).every((r) => typeof r === "function")).toBe(true);
  });

  it("buyers only reach their own property", () => {
    expect(allowed(chef, "getOrder", ["saba-rock", "MB-1"])).toBe(true);
    expect(allowed(chef, "getOrder", ["oil-nut-bay", "MB-1"])).toBe(false);
    expect(allowed(chef, "listOrdersFull", ["saba-rock"])).toBe(true);
    expect(allowed(chef, "listOrdersFull", ["oil-nut-bay"])).toBe(false);
    expect(allowed(chef, "placeOrder", [{ propertyId: "oil-nut-bay" }])).toBe(false);
    expect(allowed(receiver, "placeOrder", [{ propertyId: "saba-rock" }])).toBe(false); // receivers check in, they don't order
    expect(allowed(receiver, "checkIn", ["saba-rock"])).toBe(true);
  });

  it("bartenders order, answer changes and check in like a chef — but don't approve money", () => {
    expect(allowed(bartender, "placeOrder", [{ propertyId: "saba-rock" }])).toBe(true);
    expect(allowed(bartender, "answerChange", ["saba-rock"])).toBe(true);
    expect(allowed(bartender, "checkIn", ["saba-rock"])).toBe(true);
    expect(allowed(bartender, "placeOrder", [{ propertyId: "oil-nut-bay" }])).toBe(false);
    expect(allowed(bartender, "approvePaymentRun", ["saba-rock", "2026-12"])).toBe(false);
    expect(allowed(bartender, "listCardCharges", ["saba-rock"])).toBe(false);
  });

  it("money: only the property's accounts/purchasing/owner approve — never MarketBVI", () => {
    expect(allowed(accounts, "approvePaymentRun", ["saba-rock", "2026-12"])).toBe(true);
    expect(allowed(chef, "approvePaymentRun", ["saba-rock", "2026-12"])).toBe(false);
    expect(allowed(desk, "approvePaymentRun", ["saba-rock", "2026-12"])).toBe(false);
    expect(allowed(chef, "listCardCharges", ["saba-rock"])).toBe(false);
    expect(allowed(accounts, "listCardCharges", [])).toBe(false); // all charges = team only
  });

  it("vendors only reach their own orders; packers can't answer credits or see payments", () => {
    expect(allowed(riteway, "listVendorOrders", ["riteway"])).toBe(true);
    expect(allowed(riteway, "listVendorOrders", ["tico"])).toBe(false);
    expect(allowed(packer, "confirmVendorOrder", ["riteway"])).toBe(true);
    expect(allowed(packer, "answerCredit", ["riteway"])).toBe(false);
    expect(allowed(packer, "listPaymentRunsForVendor", ["riteway"])).toBe(false);
    expect(allowed(riteway, "recordCheckpoints", [[], {}, { vendorId: "tico" }])).toBe(false);
  });

  it("drivers: hand-overs only", () => {
    expect(allowed(driver, "recordCheckpoints", [[{ stage: "collected" }, { stage: "handed_over" }], {}, {}])).toBe(true);
    // a driver never records the vendor's drop or the ferry leaving
    expect(allowed(driver, "recordCheckpoints", [[{ stage: "dropped" }], {}, {}])).toBe(false);
    expect(allowed(driver, "recordCheckpoints", [[{ stage: "collected" }, { stage: "departed" }], {}, {}])).toBe(false);
    expect(allowed(driver, "recordCheckpoints", [[], {}, {}])).toBe(false);
    expect(allowed(desk, "recordCheckpoints", [[{ stage: "departed" }], {}, {}])).toBe(true);
    expect(allowed(driver, "reportNoBoat", [])).toBe(true);
    expect(allowed(driver, "listOrders", ["saba-rock"])).toBe(false);
    expect(allowed(driver, "listCardCharges", [])).toBe(false);
    expect(allowed(driver, "sortProblem", [])).toBe(false);
  });

  it("team-only actions", () => {
    for (const m of ["applyNineThirtyRule", "runAdjustments", "decideCredit", "listProblems", "sortProblem", "remindVendor"]) {
      expect(allowed(desk, m, [])).toBe(true);
      expect(allowed(chef, m, [])).toBe(false);
      expect(allowed(riteway, m, [])).toBe(false);
    }
    expect(allowed(chef, "resetDemo", [])).toBe(false);
  });
});

describe("handler on a real Postgres", () => {
  async function svc() {
    const { sql } = await freshDb();
    return createMarketService(pgStore(sql), { properties, vendors, products }, mockProcessor);
  }

  it("the server sets who acted — a browser can't sign as someone else", async () => {
    const s = await svc();
    const r = (await handle(s, chef, "placeOrder", [{ propertyId: "saba-rock", deliveryDate: "2027-03-02", lines: [{ productId: "rw-limes", qty: 1 }], notes: {} }, "Gordon Ramsay"])) as { order: { id: string; placedBy: string } };
    expect(r.order.placedBy).toBe("Chef Marco");
    const vo = (await handle(s, riteway, "listVendorOrders", ["riteway"])) as { id: string }[];
    await expect(handle(s, ctx("vendor_admin", { vendorId: "tico" }), "getVendorOrder", ["riteway", vo[0].id])).rejects.toThrow(/Not allowed/);
  }, 60_000);

  it("drivers get vendor orders without prices", async () => {
    const s = await svc();
    await handle(s, chef, "placeOrder", [{ propertyId: "saba-rock", deliveryDate: "2027-03-02", lines: [{ productId: "rw-limes", qty: 2 }], notes: {} }]);
    const vos = (await handle(s, driver, "listAllVendorOrders", [])) as { lines: { price: number }[]; shipment: { goods: number } }[];
    expect(vos[0].lines[0].price).toBe(0);
    expect(vos[0].shipment.goods).toBe(0);
  }, 60_000);

  it("refuses unknown and demo-only actions", async () => {
    const s = await svc();
    await expect(handle(s, desk, "resetDemo", [])).rejects.toThrow();
    await expect(handle(s, desk, "dropDatabase", [])).rejects.toThrow(/Not allowed/);
  }, 60_000);
});
