import { describe, expect, it } from "vitest";
import { answerLine } from "./answers";
import { answerSettings } from "./settings";
import type { VendorOrder } from "./types";

describe("pilot: no 'find elsewhere' (founder, 8/12)", () => {
  it("is off, and the server refuses it", () => {
    expect(answerSettings.findElsewhere).toBe(false);
    const vo = { lines: [{ id: "l1", productId: "p", change: { kind: "out" }, answer: null }] } as unknown as VendorOrder;
    expect(() => answerLine(vo, "l1", { choice: "find_elsewhere", by: "x", at: "" } as never)).toThrow(/doesn't fit/);
    expect(answerLine(vo, "l1", { choice: "fine", by: "x", at: "" } as never).lines[0].answer?.choice).toBe("fine");
  });
});
