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

  it("drivers never get a first sign-off waiting for approval (it carries new prices and the vendor's note)", async () => {
    const vo = {
      id: "MB-1-RW", orderId: "MB-1", vendorId: "riteway", propertyId: "saba-rock", status: "sent", lines: [], credits: [], checkpoints: [], checkIn: null,
      note: "", vendorNote: "", confirmedBy: null, shipment: { route: "speedys_gun_creek", deliveryDate: "2099-01-01", goods: 10 },
      confirmDraft: { by: "Tony", at: "2099-01-01T00:00:00Z", input: { lines: { l1: { qtyConfirmed: 1, change: { kind: "price", newPrice: 99 } } }, boxesPacked: 1, heavyBoxesPacked: 0, newDayOffer: null, vendorNote: "secret" } },
    };
    const fake = { listProperties: async () => [], listVendors: async () => [], listAllVendorOrders: async () => [vo] } as never;
    const vos = (await handle(fake, driver, "listAllVendorOrders", [])) as { confirmDraft?: unknown }[];
    expect(vos).toHaveLength(1);
    expect(vos[0].confirmDraft ?? null).toBeNull();
  });

  it("refuses unknown and demo-only actions", async () => {
    const s = await svc();
    await expect(handle(s, desk, "resetDemo", [])).rejects.toThrow();
    await expect(handle(s, desk, "dropDatabase", [])).rejects.toThrow(/Not allowed/);
  }, 60_000);
});

describe("every role: what it needs and nothing more", () => {
  const P = "saba-rock";
  const at = (role: Ctx["memberships"][number]["role"]) => ctx(role, { propertyId: P });
  const purchasing = at("purchasing");
  const owner = at("owner");
  const admin = ctx("admin");
  const accountManager = ctx("account_manager");

  it("ordering roles (chef, bartender, purchasing, owner) order and answer; accounts and receiving don't", () => {
    for (const c of [chef, bartender, purchasing, owner]) {
      expect(allowed(c, "placeOrder", [{ propertyId: P }])).toBe(true);
      expect(allowed(c, "answerChange", [P])).toBe(true);
    }
    for (const c of [accounts, receiver]) {
      expect(allowed(c, "placeOrder", [{ propertyId: P }])).toBe(false);
      expect(allowed(c, "answerChange", [P])).toBe(false);
    }
  });

  it("every kitchen role sees its orders and checks in", () => {
    for (const c of [chef, bartender, purchasing, owner, accounts, receiver]) {
      for (const m of ["listOrders", "listOrdersFull", "getOrder", "checkIn"]) {
        expect(allowed(c, m, [P]), m).toBe(true);
        expect(allowed(c, m, ["oil-nut-bay"]), m).toBe(false);
      }
    }
  });

  it("money (statements, approve, mark paid, card) is accounts, purchasing and owner only", () => {
    for (const m of ["listPaymentRuns", "approvePaymentRun", "markRunSent", "getCard", "setCard", "listCardCharges"]) {
      for (const c of [accounts, purchasing, owner]) {
        expect(allowed(c, m, [P]), m).toBe(true);
        expect(allowed(c, m, ["oil-nut-bay"]), m).toBe(false);
      }
      for (const c of [chef, bartender, receiver, riteway, packer, driver]) expect(allowed(c, m, [P]), m).toBe(false);
    }
  });

  it("a role at one kitchen gives nothing at another (chef here + accounts there can't approve here)", () => {
    const mixed: Ctx = { userId: "u", name: "Two hats", memberships: [{ role: "chef", propertyId: P, vendorId: null }, { role: "accounts", propertyId: "ikigai", vendorId: null }] };
    expect(allowed(mixed, "approvePaymentRun", [P, "2026-12"])).toBe(false);
    expect(allowed(mixed, "approvePaymentRun", ["ikigai", "2026-12"])).toBe(true);
    expect(allowed(mixed, "placeOrder", [{ propertyId: "ikigai" }])).toBe(false);
  });

  it("MarketBVI never approves or marks a kitchen's pay run, and never marks a vendor's payment received", () => {
    for (const c of [desk, admin, accountManager]) {
      expect(allowed(c, "approvePaymentRun", [P, "2026-12"])).toBe(false);
      expect(allowed(c, "markRunSent", [P, "run"])).toBe(false);
      expect(allowed(c, "markReceived", ["riteway", "run"])).toBe(false);
    }
  });

  it("every team role runs the desk: bank transfers, moves, problems, all orders", () => {
    for (const c of [desk, admin, accountManager]) {
      for (const m of ["markChargesPaid", "moveShipment", "listProblems", "sortProblem", "listAllOrders", "listAllVendorOrders", "decideCredit", "remindBuyer", "logOrderEvent", "runDueJobs"]) {
        expect(allowed(c, m, []), m).toBe(true);
      }
    }
    for (const c of [chef, accounts, receiver, riteway, packer, driver]) {
      for (const m of ["markChargesPaid", "moveShipment", "decideCredit", "remindBuyer", "logOrderEvent", "runDueJobs", "runAdjustments"]) expect(allowed(c, m, []), m).toBe(false);
    }
  });

  it("vendors: only their own orders; the office marks payments received, packers don't; no kitchen data", () => {
    expect(allowed(riteway, "markReceived", ["riteway", "run"])).toBe(true);
    expect(allowed(riteway, "markReceived", ["tico", "run"])).toBe(false);
    expect(allowed(packer, "markReceived", ["riteway", "run"])).toBe(false);
    expect(allowed(riteway, "getVendorOrder", ["tico", "x"])).toBe(false);
    expect(allowed(riteway, "confirmVendorOrder", ["tico", "x"])).toBe(false);
    expect(allowed(riteway, "answerCredit", ["tico", "x"])).toBe(false);
    for (const m of ["listOrders", "getOrder", "placeOrder", "listAllOrders", "listAllVendorOrders", "listCardCharges", "listPaymentRuns"]) {
      expect(allowed(riteway, m, m === "placeOrder" ? [{ propertyId: P }] : [P]), m).toBe(false);
    }
  });

  it("drivers: their run and the no-boat call only", () => {
    expect(allowed(driver, "listAllVendorOrders", [])).toBe(true);
    for (const m of ["placeOrder", "checkIn", "answerChange", "confirmVendorOrder", "approvePaymentRun", "markChargesPaid", "moveShipment", "getOrder", "listVendorOrders"]) {
      expect(allowed(driver, m, m === "placeOrder" ? [{ propertyId: P }] : m === "confirmVendorOrder" || m === "listVendorOrders" ? ["riteway"] : [P]), m).toBe(false);
    }
  });

  it("approving and marking paid need the two-step code when two-step is on", async () => {
    const { hasTwoStep, twoStep } = await import("./permissions");
    expect([...twoStep].sort()).toEqual(["approvePaymentRun", "markRunSent", "setCard"]);
    expect(hasTwoStep(accounts, { twoStepRequired: true })).toBe(false);
    expect(hasTwoStep({ ...accounts, aal: "aal2" }, { twoStepRequired: true })).toBe(true);
  });
});

describe("handler: what each role receives", () => {
  it("drivers get no orders (only vendor orders, redacted); kitchens can't read another kitchen's order", async () => {
    const { sql } = await freshDb();
    const s = createMarketService(pgStore(sql), { properties, vendors, products }, mockProcessor);
    const r = (await handle(s, chef, "placeOrder", [{ propertyId: "saba-rock", deliveryDate: "2027-03-02", lines: [{ productId: "rw-limes", qty: 1 }], notes: {} }])) as { order: { id: string } };
    expect(await handle(s, driver, "listAllOrders", [])).toEqual([]);
    const other = ctx("chef", { propertyId: "oil-nut-bay" });
    await expect(handle(s, other, "getOrder", ["saba-rock", r.order.id])).rejects.toThrow(/Not allowed/);
    // asking for its own property with another kitchen's order id finds nothing
    expect(await handle(s, other, "getOrder", ["oil-nut-bay", r.order.id])).toBeNull();
    await expect(handle(s, receiver, "placeOrder", [{ propertyId: "saba-rock", deliveryDate: "2027-03-02", lines: [{ productId: "rw-limes", qty: 1 }], notes: {} }])).rejects.toThrow(/Not allowed/);
  }, 60_000);
});
