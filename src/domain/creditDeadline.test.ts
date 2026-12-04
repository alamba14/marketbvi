import { describe, expect, it } from "vitest";
import { answerCredit, creditStatusText } from "./delivery";
import type { CreditRequest, VendorOrder } from "./types";

const c: CreditRequest = { id: "MB-1-RW-C1", lineId: "l1", reason: "damaged", qty: 1, amount: 12, status: "requested", requestedAt: "2026-12-01T16:00:00Z" };
const vo = { credits: [c] } as unknown as VendorOrder;

describe("credit requests: 48 hours for the vendor, then the order desk (founder, 4/12)", () => {
  it("the vendor answers within 48 h", () => {
    expect(answerCredit(vo, c.id, "approved", "RiteWay", "2026-12-03T15:00:00Z").credits[0].status).toBe("approved");
  });
  it("after 48 h only the order desk decides", () => {
    expect(() => answerCredit(vo, c.id, "approved", "RiteWay", "2026-12-03T17:00:00Z")).toThrow("order desk is deciding");
    expect(creditStatusText(c, new Date("2026-12-03T17:00:00Z")).text).toBe("Order desk deciding");
  });
  it("says who decided", () => {
    expect(creditStatusText({ ...c, status: "rejected" }, new Date()).text).toBe("Order desk: no credit, paid in full");
    expect(creditStatusText({ ...c, status: "approved", disputeReason: "x" }, new Date()).text).toBe("Order desk approved");
    expect(creditStatusText({ ...c, status: "approved", decidedAt: "2026-12-02T10:00:00Z" }, new Date()).text).toBe("Approved");
  });
});
