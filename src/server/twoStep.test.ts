import { describe, expect, it } from "vitest";
import type { MarketService } from "@/data/core/service";
import { handle, TWO_STEP_NEEDED } from "./handler";
import { twoStep, type Ctx } from "./permissions";

const accounts = (aal: Ctx["aal"]): Ctx => ({ userId: "u1", name: "Ana", aal, memberships: [{ role: "accounts", propertyId: "saba-rock", vendorId: null }] });
const svc = { approvePaymentRun: async () => "approved", listPaymentRuns: async () => [] } as unknown as MarketService;

describe("two-step codes", () => {
  it("cover the money actions", () => {
    expect([...twoStep].sort()).toEqual(["approvePaymentRun", "markRunSent", "setCard"]);
  });
  it("refuse a payment approval without a code this session", async () => {
    await expect(handle(svc, accounts("aal1"), "approvePaymentRun", ["saba-rock", "2026-11", {}])).rejects.toThrow(TWO_STEP_NEEDED);
    await expect(handle(svc, accounts(undefined), "approvePaymentRun", ["saba-rock", "2026-11", {}])).rejects.toThrow(TWO_STEP_NEEDED);
  });
  it("allow it once the code was typed", async () => {
    await expect(handle(svc, accounts("aal2"), "approvePaymentRun", ["saba-rock", "2026-11", {}])).resolves.toBe("approved");
  });
  it("don't ask for a code to read", async () => {
    await expect(handle(svc, accounts("aal1"), "listPaymentRuns", ["saba-rock"])).resolves.toEqual([]);
  });
});
