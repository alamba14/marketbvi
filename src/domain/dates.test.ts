import { describe, expect, it } from "vitest";
import { dayWord, formatDay, greeting } from "./dates";

// 20:00 Tortola on Tuesday 1/12/2026 = 00:00 UTC Wednesday 2/12.
const now = new Date("2026-12-02T00:00:00Z");

describe("dates", () => {
  it("formats weekday + dd/mm", () => {
    expect(formatDay("2026-12-01")).toBe("Tuesday 01/12");
  });
  it("says today, tomorrow and the weekday within a week", () => {
    expect(dayWord("2026-12-01", now)).toBe("Today");
    expect(dayWord("2026-12-02", now)).toBe("Tomorrow");
    expect(dayWord("2026-11-30", now)).toBe("Yesterday");
    expect(dayWord("2026-12-04", now)).toBe("Friday");
    expect(dayWord("2026-12-10", now)).toBe("Thursday 10/12");
  });
  it("greets in Tortola time", () => {
    expect(greeting(now)).toBe("Good evening");
    expect(greeting(new Date("2026-12-01T13:00:00Z"))).toBe("Good morning");
  });
});
