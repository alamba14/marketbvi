import { describe, expect, it } from "vitest";
import type { MarketService } from "@/data/core/service";
import { handle } from "./handler";
import { hasTwoStep, twoStep, type Ctx } from "./permissions";
import { securitySettings } from "@/domain/settings";

const accounts = (aal: Ctx["aal"]): Ctx => ({ userId: "u1", name: "Ana", aal, memberships: [{ role: "accounts", propertyId: "saba-rock", vendorId: null }] });
const svc = { approvePaymentRun: async () => "approved", listPaymentRuns: async () => [] } as unknown as MarketService;

describe("two-step codes", () => {
  it("cover the money actions", () => {
    expect([...twoStep].sort()).toEqual(["approvePaymentRun", "markRunSent", "setCard"]);
  });
  it("when switched on, refuse a payment approval without a code this session", () => {
    const on = { twoStepRequired: true };
    expect(hasTwoStep(accounts("aal1"), on)).toBe(false);
    expect(hasTwoStep(accounts(undefined), on)).toBe(false);
    expect(hasTwoStep(accounts("aal2"), on)).toBe(true);
  });
  it("switched off for now (founder, 4/12): approvals go through without a code", async () => {
    expect(securitySettings.twoStepRequired).toBe(false);
    await expect(handle(svc, accounts("aal1"), "approvePaymentRun", ["saba-rock", "2026-11", {}])).resolves.toBe("approved");
  });
  it("allow it once the code was typed", async () => {
    await expect(handle(svc, accounts("aal2"), "approvePaymentRun", ["saba-rock", "2026-11", {}])).resolves.toBe("approved");
  });
  it("don't ask for a code to read", async () => {
    await expect(handle(svc, accounts("aal1"), "listPaymentRuns", ["saba-rock"])).resolves.toEqual([]);
  });
});
