import { describe, expect, it } from "vitest";
import { TOUR_IDLE_MS, tourExpired, type TourState } from "./tour";

// QA 25/12: a chef who opened the walkthrough and closed the app came back days later to example data.
describe("the walkthrough ends by itself", () => {
  const s: TourState = { role: "chef", step: 2, real: null, carts: {}, at: Date.parse("2026-12-25T12:00:00Z") };
  it("stays while it's being used", () => {
    expect(tourExpired(s, s.at! + TOUR_IDLE_MS - 1)).toBe(false);
  });
  it("ends after two hours unused, and a walkthrough saved before the time was kept ends at once", () => {
    expect(tourExpired(s, s.at! + TOUR_IDLE_MS + 1)).toBe(true);
    expect(tourExpired({ ...s, at: undefined })).toBe(true);
  });
});
