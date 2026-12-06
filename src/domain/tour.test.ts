import { describe, expect, it } from "vitest";
import { TOUR_STEPS, tourFor } from "./tour";
import type { Role } from "./types";

describe("how an order moves (tour)", () => {
  const roles: Role[] = ["chef", "bartender", "purchasing", "receiver", "accounts", "owner", "vendor_admin", "vendor_staff", "driver", "order_desk"];
  it("every role has steps of its own", () => {
    for (const r of roles) expect(tourFor(r).filter((s) => s.mine).length, r).toBeGreaterThan(0);
  });
  it("roles do only their own jobs", () => {
    const mine = (r: Role) => tourFor(r).filter((s) => s.mine).map((s) => s.id);
    expect(mine("chef")).toEqual(["order", "answer", "handover", "checkin"]);
    expect(mine("receiver")).toEqual(["checkin"]);
    expect(mine("driver")).toEqual(["handover"]);
    expect(mine("vendor_staff")).not.toContain("credit");
    expect(mine("accounts")).toEqual(["payday"]);
  });
  it("short, and times and fees come from settings", () => {
    for (const s of TOUR_STEPS) expect(s.line.split(" ").length, s.id).toBeLessThanOrEqual(22);
    const text = JSON.stringify(TOUR_STEPS);
    expect(text).toContain("6 pm");
    expect(text).toContain("9:30 pm");
    expect(text).toContain("$35.00 up to 3 boxes");
    expect(tourFor("driver").find((s) => s.id === "handover")!.yours).not.toContain("$"); // the driver never sees money
  });
});
