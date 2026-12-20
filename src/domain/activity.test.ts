import { describe, expect, it } from "vitest";
import { actionText, buildActivity, cleanSearch, screenOf, type ActivityPerson, type ActivityPlace, type ActivityRow } from "./activity";

const mangia: ActivityPlace = { id: "mangia", name: "Mangia", kind: "vendor" };
const ikigai: ActivityPlace = { id: "ikigai", name: "Ikigai", kind: "kitchen" };
const team: ActivityPlace = { id: "marketbvi", name: "MarketBVI", kind: "team" };
const person = (userId: string, place: ActivityPlace, role: string, firstSeen: string, lastSeen = firstSeen): ActivityPerson => ({
  userId, name: userId, email: `${userId}@x.com`, firstSeen, lastSeen, roles: [{ role, place }],
});
const row = (userId: string, day: string, kind: ActivityRow["kind"], what: string, hits = 1): ActivityRow => ({
  userId, day, kind, what, hits, lastAt: `${day}T15:00:00.000Z`, device: "phone", standalone: false,
});
const noFacts = { ordersPlaced: [], vendorOrders: [], productChanges: [], textsSent: [] };

describe("activity: screens, actions, searches", () => {
  it("names screens and folds ids", () => {
    expect(screenOf("/buyer/shop")).toBe("Shop");
    expect(screenOf("/buyer/orders/MB-3022")).toBe("An order");
    expect(screenOf("/buyer/orders/MB-3022/po/MB-3022-MF")).toBe("Purchase order");
    expect(screenOf("/vendor/orders/MB-3022-MF?x=1")).toBe("An order (vendor)");
    expect(screenOf("/vendor/")).toBe("Today (vendor)");
    expect(screenOf("/nowhere")).toBeNull();
  });
  it("puts actions in plain words", () => {
    expect(actionText("placeOrder")).toBe("Placed an order");
    expect(actionText("moveShipment")).toBe("Move shipment");
  });
  it("keeps only real search words", () => {
    expect(cleanSearch("  Yuzu   JUICE ")).toBe("yuzu juice");
    expect(cleanSearch("yu")).toBeNull();
  });
});

describe("activity: the screen", () => {
  const today = "2026-12-20";
  const people = [
    person("hemraj", mangia, "vendor_admin", "2026-12-14T15:00:00Z", "2026-12-20T13:00:00Z"),
    person("anthony", mangia, "vendor_admin", "2026-12-18T15:00:00Z", "2026-12-19T15:00:00Z"),
    person("chef", ikigai, "chef", "2026-12-05T15:00:00Z"),
    person("bart", ikigai, "bartender", "2026-12-12T15:00:00Z"),
    person("fresh", ikigai, "purchasing", "2026-12-19T15:00:00Z"),
    person("desk", team, "order_desk", "2026-12-01T15:00:00Z", "2026-12-20T15:00:00Z"),
  ];
  const rows = [
    row("hemraj", "2026-12-18", "screen", "Today (vendor)", 3),
    row("hemraj", "2026-12-19", "screen", "Products (vendor)"),
    row("hemraj", "2026-12-20", "action", "confirm"),
    row("anthony", "2026-12-19", "screen", "An order (vendor)", 2),
    row("fresh", "2026-12-19", "search_none", "yuzu juice", 2),
    row("desk", "2026-12-20", "screen", "Desk: To do", 40),
  ];
  const facts = {
    ...noFacts,
    ordersPlaced: [{ userId: "fresh", propertyId: "ikigai", at: "2026-12-19T15:30:00Z" }],
    vendorOrders: [
      { vendorId: "mangia", confirmedAt: "2026-12-18T16:00:00Z", confirmBy: "2026-12-18T17:00:00Z", deliveryDate: "2026-12-19", status: "confirmed" },
      { vendorId: "mangia", confirmedAt: "2026-12-19T18:00:00Z", confirmBy: "2026-12-19T17:00:00Z", deliveryDate: "2026-12-21", status: "confirmed" },
      { vendorId: "mangia", confirmedAt: null, confirmBy: "2026-12-20T17:00:00Z", deliveryDate: "2026-12-22", status: "sent" },
    ],
  };
  const v = buildActivity({ today, days: 7, people, rows, facts, places: [mangia, ikigai, team] });
  const label = (u: string) => v.people.find((p) => p.userId === u)?.label;

  it("labels people: hooked, exploring, gone quiet, never came back", () => {
    expect(label("hemraj")).toBe("hooked"); // 14, 18, 19, 20 → 3 in the last 7 days
    expect(label("anthony")).toBe("exploring");
    expect(label("bart")).toBe("gone"); // one day, 8 days ago
    expect(label("chef")).toBe("gone");
    expect(label("fresh")).toBe("exploring"); // new: not judged yet
    expect(v.labels).toEqual({ hooked: 1, exploring: 2, quiet: 0, gone: 2 });
  });

  it("leaves the MarketBVI team out", () => {
    expect(v.people.map((p) => p.userId)).not.toContain("desk");
    expect(v.tiles.withAccess).toBe(5);
    expect(v.screens.map((s) => s.what)).not.toContain("Desk: To do");
  });

  it("counts the funnel and tiles", () => {
    expect(v.tiles.cameBack).toBe(2); // hemraj, anthony
    expect(v.tiles.didSomething).toBe(2); // hemraj confirmed, fresh ordered
    expect(v.tiles.active).toBe(3); // hemraj, anthony, fresh in 14–20/12
    expect(v.funnel.map((f) => f.count)).toEqual([5, 2, 2, 1]);
  });

  it("shows each person's screens, actions and missed searches", () => {
    const h = v.people.find((p) => p.userId === "hemraj")!;
    expect(h.week).toEqual([true, false, false, false, true, true, true]);
    expect(h.screens[0]).toEqual({ what: "Today (vendor)", hits: 3 });
    expect(h.actions).toEqual([{ what: "Confirmed an order", hits: 1 }]);
    const f = v.people.find((p) => p.userId === "fresh")!;
    expect(f.actions).toEqual([{ what: "Placed an order", hits: 1 }]);
    expect(f.searchesMissed).toEqual(["yuzu juice"]);
    expect(v.searchesMissed).toEqual([{ what: "yuzu juice", hits: 2 }]);
  });

  it("sums up each kitchen and vendor", () => {
    const m = v.places.find((p) => p.id === "mangia")!;
    expect(m).toMatchObject({ people: 2, active: 2, received: 3, confirmed: 2, onTime: 1 });
    const k = v.places.find((p) => p.id === "ikigai")!;
    expect(k).toMatchObject({ people: 3, active: 1, ordersPlaced: 1 });
  });
});
