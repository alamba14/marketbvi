import { expect, it } from "vitest";
import { possessive, qtyUnit } from "./words";
it("words", () => {
  expect(possessive("Gourmet Foods")).toBe("Gourmet Foods’");
  expect(possessive("RiteWay")).toBe("RiteWay’s");
  expect(qtyUnit(2, "case")).toBe("2 cases");
  expect(qtyUnit(1, "box")).toBe("1 box");
  expect(qtyUnit(3, "box")).toBe("3 boxes");
  expect(qtyUnit(5, "lb")).toBe("5 lb");
  expect(qtyUnit(2, "bottle")).toBe("2 bottles");
});
