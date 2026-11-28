import { describe, expect, it } from "vitest";
import { computeCharges, gunCreekFee, serviceCharge, speedysFreight } from "./money";

describe("money (developer brief §3.4 worked example)", () => {
  it("Saba Rock $2,000, 12 boxes, 1 heavy → $505.08", () => {
    const c = computeCharges({ goods: 2000, gunCreekBoxes: 12, speedysBoxes: 12, speedysHeavyBoxes: 1 });
    expect(c.serviceCharge).toBe(300);
    expect(c.gunCreek).toBe(107);
    expect(c.freight).toBe(81);
    expect(c.subtotal).toBe(488);
    expect(c.cardFee).toBe(17.08);
    expect(c.total).toBe(505.08);
  });

  it("orders over $3,000 pay 12% on the whole order", () => {
    expect(serviceCharge(4000)).toBe(480);
    expect(serviceCharge(3000)).toBe(450); // exactly $3,000 is not "over"
  });

  it("$10 minimum service charge", () => {
    expect(serviceCharge(40)).toBe(10);
    expect(serviceCharge(0)).toBe(0);
  });

  it("Gun Creek: $35 up to 3 boxes, $8 per extra", () => {
    expect(gunCreekFee(0)).toBe(0);
    expect(gunCreekFee(1)).toBe(35);
    expect(gunCreekFee(3)).toBe(35);
    expect(gunCreekFee(4)).toBe(43);
  });

  it("Speedy's freight $6 / $15 heavy", () => {
    expect(speedysFreight(5, 2)).toBe(48);
    expect(speedysFreight(2, 5)).toBe(30); // heavy can't exceed boxes
  });
});
