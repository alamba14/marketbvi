import { describe, expect, it } from "vitest";
import { properties, vendors } from "../data/mock/seed";
import { remittanceText } from "./settle";
import type { PaymentLine, PaymentRun } from "./types";

const line: PaymentLine = {
  vendorId: "riteway",
  invoices: [{ vendorOrderId: "MB-3001-RW", amount: 95.47 }, { vendorOrderId: "MB-3002-RW", amount: 74 }],
  credits: [{ creditId: "MB-3001-RW-C1", amount: 58 }],
  held: [{ creditId: "MB-3002-RW-C1", amount: 30 }],
  released: [],
  total: 169.47,
};
const run = { id: "PR-saba-rock-2026-11", month: "2026-11", payDate: "2026-12-05", lines: [line] } as unknown as PaymentRun;

describe("remittance advice (flow 5: matches the vendor's view)", () => {
  it("shows each invoice in full, then what came off it, then the total", () => {
    const t = remittanceText(run, line, properties[0], vendors.find((v) => v.id === "riteway")!);
    expect(t).toContain("INV-MB-3001-RW: $153.47");
    expect(t).toContain("less credit MB-3001-RW-C1: −$58.00");
    expect(t).toContain("INV-MB-3002-RW: $104.00");
    expect(t).toContain("held while credit MB-3002-RW-C1 is decided: −$30.00");
    expect(t).toContain("Total paid: $169.47");
  });

  it("names the kitchen's PO number beside each invoice when it has its own (the number the vendor quoted)", () => {
    const pos: Record<string, string> = { "MB-3001-RW": "IKG-1042" };
    const t = remittanceText(run, line, properties[0], vendors.find((v) => v.id === "riteway")!, (id) => pos[id]);
    expect(t).toContain("INV-MB-3001-RW (PO IKG-1042): $153.47");
    expect(t).toContain("INV-MB-3002-RW: $104.00");
  });
});
