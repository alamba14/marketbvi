import { describe, expect, it } from "vitest";
import { feeSettings } from "./settings";
import { cents, computeCharges, gunCreekFee, gunCreekShare, serviceAdjustment, serviceCharge, speedysFreight } from "./money";

// The brief's examples were written with a 3.5% card fee. The founder dropped it on 8/12 (covered by the
// service charge), so they run with the brief's settings, and the live settings are tested next to them.
const BRIEF = { ...feeSettings, cardFeeRate: 0.035 };

describe("money (developer brief §3.4 worked example)", () => {
  it("no separate card fee (founder, 8/12): the same order costs $488.00", () => {
    const c = computeCharges({ goods: 2000, gunCreekBoxes: 12, speedysBoxes: 12, speedysHeavyBoxes: 1 });
    expect(feeSettings.cardFeeRate).toBe(0);
    expect(c.cardFee).toBe(0);
    expect(c.total).toBe(488);
    expect(serviceAdjustment(1940, 300)).toMatchObject({ cardFee: 0, total: -9 });
  });

  it("Saba Rock $2,000, 12 boxes, 1 heavy → $505.08", () => {
    const c = computeCharges({ goods: 2000, gunCreekBoxes: 12, speedysBoxes: 12, speedysHeavyBoxes: 1 }, BRIEF);
    expect(c.serviceCharge).toBe(300);
    expect(c.gunCreek).toBe(107);
    expect(c.freight).toBe(81);
    expect(c.subtotal).toBe(488);
    expect(c.cardFee).toBe(17.08);
    expect(c.total).toBe(505.08);
  });

  it("15% on every order (founder 13/12: no 12% for large orders), so a short never raises the rate", () => {
    expect(serviceCharge(4000)).toBe(600);
    expect(serviceCharge(3000)).toBe(450);
    expect(serviceCharge(3192)).toBe(478.8);
    expect(serviceCharge(2856)).toBe(428.4); // after a short: lower, never higher
  });

  it("a large-order rate still works if it comes back as a setting", () => {
    const withLarge = { ...feeSettings, serviceRateLarge: 0.12 };
    expect(serviceCharge(4000, withLarge)).toBe(480);
    expect(serviceCharge(3000, withLarge)).toBe(450); // exactly $3,000 is not "over"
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

describe("rounding and weekly adjustments (brief §3.4)", () => {
  it("rounds half away from zero for refunds too", () => {
    expect(cents(0.315)).toBe(0.32);
    expect(cents(-0.315)).toBe(-0.32);
    expect(cents(-0.0001)).toBe(0);
  });

  it("a $60 credit on the $2,000 order refunds $9.32", () => {
    const a = serviceAdjustment(1940, 300, BRIEF);
    expect(a.serviceDelta).toBe(-9);
    expect(a.cardFee).toBe(-0.32);
    expect(a.total).toBe(-9.32);
  });

  it("crossing the $3,000 line changes the rate on the whole order", () => {
    // charged 12% on $3,100 = $372; a $200 credit → $2,900 at 15% = $435 → top-up $63 + fee
    const a = serviceAdjustment(2900, 372, BRIEF);
    expect(a.serviceDelta).toBe(63);
    expect(a.total).toBe(65.21);
  });

  it("nothing changed → nothing to adjust", () => {
    expect(serviceAdjustment(2000, 300).total).toBe(0);
  });
});

describe("one Gun Creek trip = one fee (founder, 5/12)", () => {
  it("a second order on the same trip pays only what its boxes add", () => {
    expect(gunCreekShare(2, 0)).toBe(35); // first order, 2 boxes
    expect(gunCreekShare(1, 2)).toBe(0); // 3 boxes together: still $35
    expect(gunCreekShare(2, 2)).toBe(8); // 4 boxes together: $43 in all
    expect(gunCreekShare(2, 0) + gunCreekShare(2, 2)).toBe(gunCreekFee(4));
    expect(gunCreekShare(0, 5)).toBe(0);
  });
  it("trips add up, one fee each", () => {
    const c = computeCharges({ goods: 200, gunCreekBoxes: 99, gunCreekTrips: [{ boxes: 2, before: 0 }, { boxes: 1, before: 0 }], speedysBoxes: 3, speedysHeavyBoxes: 0 });
    expect(c.gunCreek).toBe(70); // two sailings = two trips
  });
});
