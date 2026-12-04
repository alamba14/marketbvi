import { describe, expect, it } from "vitest";
import { can } from "./roles";

describe("what each role sees", () => {
  it("only ordering roles order; only money roles pay", () => {
    expect(can(["receiver"], "order")).toBe(false);
    expect(can(["accounts"], "order")).toBe(false);
    expect(can(["bartender"], "order")).toBe(true);
    expect(can(["chef"], "money")).toBe(false);
    expect(can(["purchasing"], "money")).toBe(true);
    expect(can(["receiver"], "checkIn")).toBe(true);
  });
  it("packing staff aren't the vendor's office; only admins manage people", () => {
    expect(can(["vendor_staff"], "vendorOffice")).toBe(false);
    expect(can(["vendor_admin"], "vendorOffice")).toBe(true);
    expect(can(["order_desk"], "admin")).toBe(false);
    expect(can(["order_desk", "admin"], "admin")).toBe(true);
  });
  it("the demo (no roles) can do everything", () => {
    expect(can(undefined, "money")).toBe(true);
  });
});
