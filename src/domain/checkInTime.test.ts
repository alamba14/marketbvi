import { describe, expect, it } from "vitest";
import { checkInTime } from "./delivery";
import type { VendorOrder } from "./types";

const vo = { checkpoints: [{ stage: "handed_over", count: 3, at: "2026-12-04T15:00:00Z", by: "Driver" }] } as unknown as VendorOrder;
const now = new Date("2026-12-04T19:00:00Z");

describe("check-in time when saved with no signal", () => {
  it("is now for a normal check-in", () => {
    expect(checkInTime(vo, undefined, now)).toEqual({ at: now.toISOString(), offline: false });
  });
  it("keeps the time it was really done", () => {
    expect(checkInTime(vo, "2026-12-04T16:10:00Z", now)).toEqual({ at: "2026-12-04T16:10:00.000Z", offline: true });
  });
  it("refuses times that can't be right", () => {
    expect(checkInTime(vo, "2026-12-04T14:00:00Z", now).offline).toBe(false); // before the boxes were handed over
    expect(checkInTime(vo, "2026-12-04T21:00:00Z", now).offline).toBe(false); // in the future
    expect(checkInTime(vo, "nonsense", now).offline).toBe(false);
    const old = { checkpoints: [] } as unknown as VendorOrder;
    expect(checkInTime(old, "2026-12-01T10:00:00Z", now).offline).toBe(false); // older than the auto-accept window
  });
});
