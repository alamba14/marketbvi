import { describe, expect, it } from "vitest";
import { actionText, buildActivity, cleanSearch, deviceOf, eventAction, screenOf, type ActivityPerson, type ActivityPlace, type ActivityRow } from "./activity";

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
    { ...person("founder", team, "admin", "2026-12-01T15:00:00Z"), roles: [{ role: "admin", place: team }, { role: "chef", place: ikigai }] },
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
    expect(v.people.map((p) => p.userId)).not.toContain("founder"); // a test chef role doesn't count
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

describe("activity: the days before recording started", () => {
  const today = "2026-12-20";
  const people = [
    person("ayumi", ikigai, "chef", "2026-12-05T22:00:00Z"),
    { ...person("hemraj", mangia, "vendor_admin", "2026-12-18T15:00:00Z"), name: "Hemraj Harridial" },
    person("nigel", mangia, "vendor_admin", "2026-12-18T15:00:00Z"),
  ];
  const facts = {
    ...noFacts,
    productChanges: [
      { userId: "nigel", vendorId: "mangia", at: "2026-12-18T19:00:00Z", kind: "removed" },
      { userId: "hemraj", vendorId: "mangia", at: "2026-12-18T19:00:00Z", kind: "changed" },
    ],
    appOpens: [
      { userId: "ayumi", at: "2026-12-16T15:00:00Z", device: "phone" as const },
      { userId: "ayumi", at: "2026-12-18T15:00:00Z", device: null },
      { userId: "ayumi", at: "2026-12-20T15:00:00Z", device: null },
    ],
    orderEvents: [
      { who: "Hemraj Harridial", at: "2026-12-18T19:53:00Z", text: "Mangia confirmed with 1 change" },
      { who: "MarketBVI · alamba14", at: "2026-12-18T19:00:00Z", text: "Sea World confirmed" },
      { who: "alamba14", at: "2026-12-18T19:00:00Z", text: "Order sent to 2 vendors" },
    ],
  };
  const v = buildActivity({ today, days: 7, people, rows: [row("ayumi", "2026-12-20", "search", "salmon", 2), row("hemraj", "2026-12-20", "search_none", "ebi no"), row("hemraj", "2026-12-20", "search_none", "ebi nobashi")], facts, places: [mangia, ikigai] });
  const p = (u: string) => v.people.find((x) => x.userId === u)!;

  it("counts the days the app was open from sign-in renewals", () => {
    expect(p("ayumi").week).toEqual([false, false, true, false, true, false, true]);
    expect(p("ayumi").opens).toBe(3);
    expect(p("ayumi").label).toBe("hooked");
    expect(p("ayumi").device).toBe("Phone");
  });

  it("matches the order history to people by name, and splits product changes", () => {
    expect(p("hemraj").actions).toEqual([
      { what: "Confirmed an order", hits: 1 },
      { what: "Changed products", hits: 1 },
    ]);
    expect(p("nigel").actions).toEqual([{ what: "Removed products", hits: 1 }]);
    expect(v.tiles.didSomething).toBe(2);
  });

  it("lists every search with who made it, nothing found marked", () => {
    expect(v.searches).toEqual([
      { what: "salmon", hits: 2, found: true, who: ["ayumi"] },
      { what: "ebi nobashi", hits: 1, found: false, who: ["Hemraj Harridial"] }, // "ebi no" was a pause while typing
    ]);
    expect(p("ayumi").searches).toEqual([{ what: "salmon", hits: 2, found: true }]);
  });

  it("reads devices and order lines", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)")).toBe("phone");
    expect(deviceOf("Mozilla/5.0 (X11; Linux x86_64)")).toBe("computer");
    expect(deviceOf("Vercel Edge Functions")).toBeNull();
    expect(eventAction("Order sent to 2 vendors")).toBeNull();
    expect(eventAction("Sea World checked in by John")).toBe("checkIn");
  });
});
