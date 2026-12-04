import { describe, expect, it } from "vitest";
import { finalGoods } from "./answers";
import { maxWeight, normalizeLine } from "./confirm";
import type { OrderLine, VendorOrder } from "./types";

const mahi = { id: "l1", productId: "rw-mahi", name: "Mahi mahi", unit: "lb", qtyOrdered: 3, price: 12.49, qtyConfirmed: null, change: null, answer: null } as unknown as OrderLine;

describe("by-weight items: the vendor enters the real weight (±20%, founder 4/12)", () => {
  it("invoices a real weight within ±20% with no answer needed", () => {
    expect(normalizeLine(mahi, { qtyConfirmed: 3.4, change: null }, true)).toEqual({ qtyConfirmed: 3.4, change: null });
    expect(normalizeLine(mahi, { qtyConfirmed: 2.5, change: null }, true)).toEqual({ qtyConfirmed: 2.5, change: null });
  });
  it("caps at ordered + 20% and calls anything under −20% a short", () => {
    expect(maxWeight(mahi)).toBe(3.6);
    expect(normalizeLine(mahi, { qtyConfirmed: 5, change: null }, true).qtyConfirmed).toBe(3.6);
    expect(normalizeLine(mahi, { qtyConfirmed: 2, change: null }, true).change?.kind).toBe("short");
  });
  it("whole-unit items still can't go above what was ordered", () => {
    expect(normalizeLine(mahi, { qtyConfirmed: 3.4, change: null }, false)).toEqual({ qtyConfirmed: 3, change: null });
  });
  it("the goods total uses the real weight, to the cent", () => {
    const vo = { status: "confirmed", lines: [{ ...mahi, qtyConfirmed: 3.4 }] } as unknown as VendorOrder;
    expect(finalGoods(vo)).toBe(42.47); // 3.4 × 12.49 = 42.466
  });
});
