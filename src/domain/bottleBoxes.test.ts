import { describe, expect, it } from "vitest";
import { computeCharges } from "./money";
import { addToMix, estimateMixBoxes, type BoxMix } from "./planner";

const empty: BoxMix = { goods: 0, bottles: 0, cases: 0 };
const bottle = (price: number) => ({ category: "wine_spirits", unit: "bottle", price });

// Founder 28/12: The Mangrove's first real order, 9 bottles of Clase Azul ($3,514), showed 21 boxes at checkout.
describe("boxes for wine and spirits go by the bottle, not by value", () => {
  it("9 bottles of Clase Azul (like The Mangrove's cart) is 1 box: transport $35 and freight $6, not $179 and $126", () => {
    let m = empty;
    for (const [price, qty] of [[153, 2], [1720, 1], [250, 2], [420, 2], [129, 2]] as const) m = addToMix(m, bottle(price), qty);
    expect(m.bottles).toBe(9);
    const boxes = estimateMixBoxes(m);
    expect(boxes).toBe(1);
    const c = computeCharges({ goods: 3514, gunCreekBoxes: boxes, speedysBoxes: boxes, speedysHeavyBoxes: 0 });
    expect([c.gunCreek, c.freight, c.serviceCharge]).toEqual([35, 6, 527.1]);
  });
  it("12 bottles to a box; a case is a box; food still by value; never 0 boxes for something sent", () => {
    expect(estimateMixBoxes({ goods: 0, bottles: 12, cases: 0 })).toBe(1);
    expect(estimateMixBoxes({ goods: 0, bottles: 13, cases: 0 })).toBe(2);
    expect(estimateMixBoxes(addToMix(empty, { category: "wine_spirits", unit: "case", price: 300 }, 2))).toBe(2);
    expect(estimateMixBoxes(addToMix(empty, { category: "meat", unit: "lb", price: 9.34 }, 20))).toBe(2); // $186.80
    expect(estimateMixBoxes(addToMix(addToMix(empty, bottle(40), 3), { category: "dry", unit: "each", price: 20 }, 1))).toBe(2);
    expect(estimateMixBoxes(empty)).toBe(0);
  });
});
