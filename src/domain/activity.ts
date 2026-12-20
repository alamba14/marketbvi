// Activity (founder 20/12): who uses the app, how often, and what for — so we can see who is hooked,
// who is only looking around, and who has gone quiet. Pure: the server loads the rows, this works them out.
import { addDays, todayISO } from "./dates";
import { activitySettings } from "./settings";

export type ActivityKind = "screen" | "action" | "search" | "search_none";

/** One row per person, day, kind and thing (screen name, action or search words), as stored. */
export interface ActivityRow {
  userId: string;
  day: string; // YYYY-MM-DD, America/Tortola
  kind: ActivityKind;
  what: string;
  hits: number;
  lastAt: string;
  device: string | null;
  standalone: boolean;
}

export interface ActivityPlace {
  id: string;
  name: string;
  kind: "kitchen" | "vendor" | "team";
}

export interface ActivityPerson {
  userId: string;
  name: string;
  email: string;
  /** First and last time the app saw them (sign-in record): fills the days before recording started. */
  firstSeen: string;
  lastSeen: string;
  roles: { role: string; place: ActivityPlace | null }[];
}

/** Facts already in the database that count as "did something real", per person. */
export interface ActivityFacts {
  ordersPlaced: { userId: string | null; propertyId: string; at: string }[];
  vendorOrders: { vendorId: string; confirmedAt: string | null; confirmBy: string; deliveryDate: string; status: string }[];
  productChanges: { userId: string | null; vendorId: string; at: string; kind?: string }[];
  textsSent: { userId: string | null; at: string }[];
  /** Each time someone's sign-in renewed (about hourly while the app is open): the app was open then. */
  appOpens?: { userId: string; at: string; device: "phone" | "computer" | null }[];
  /** The order history: who (by name), when and what. Names are matched to people. */
  orderEvents?: { who: string; at: string; text: string }[];
}

export type ActivityLabel = "hooked" | "exploring" | "quiet" | "gone";

export const activityLabelText: Record<ActivityLabel, string> = {
  hooked: "Hooked",
  exploring: "Exploring",
  quiet: "Gone quiet",
  gone: "Never came back",
};

// ── Screens ────────────────────────────────────────────────────────────────

const SCREENS: Record<string, string> = {
  "/": "Sign-in",
  "/buyer": "Home",
  "/buyer/shop": "Shop",
  "/buyer/cart": "Your order",
  "/buyer/orders": "Orders",
  "/buyer/orders/:id": "An order",
  "/buyer/orders/:id/check-in/:id": "Check-in",
  "/buyer/orders/:id/po/:id": "Purchase order",
  "/buyer/pay": "Pay",
  "/vendor": "Today (vendor)",
  "/vendor/orders/:id": "An order (vendor)",
  "/vendor/products": "Products (vendor)",
  "/vendor/payments": "Payments (vendor)",
  "/vendor/on-the-way": "On the way (vendor)",
  "/driver": "Driver",
  "/tour": "How an order moves",
  "/team": "Desk: Today",
  "/team/todo": "Desk: To do",
  "/team/day": "Desk: Delivery day",
  "/team/pay": "Desk: Pay day",
  "/team/problems": "Desk: Problems",
  "/team/messages": "Desk: Messages",
  "/team/answer/:id": "Desk: Answer",
  "/team/confirm/:id": "Desk: Confirm",
  "/team/setup": "Admin: Kitchens and vendors",
  "/team/people": "Admin: People",
  "/team/catalog": "Admin: Catalog",
  "/team/photos": "Admin: Photos",
  "/team/alerts": "Admin: Texts",
  "/team/invites": "Admin: Invites",
  "/team/activity": "Admin: Activity",
};

/** The screen a path shows, in plain words. Order numbers and other ids are folded ("An order"). Unknown → null. */
export function screenOf(path: string): string | null {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const norm =
    "/" +
    clean
      .split("/")
      .filter(Boolean)
      .map((s, i) => (i > 0 && (/\d/.test(s) || /^[A-Z]{1,3}-/.test(s)) ? ":id" : s))
      .join("/");
  return SCREENS[norm === "/" ? "/" : norm] ?? null;
}

// ── Actions ────────────────────────────────────────────────────────────────

const ACTIONS: Record<string, string> = {
  placeOrder: "Placed an order",
  confirmVendorOrder: "Confirmed an order",
  confirm: "Confirmed an order",
  approveConfirm: "Approved a confirmation",
  answerChange: "Answered a change",
  answerChanges: "Answered changes",
  checkIn: "Checked in a delivery",
  recordDrop: "Dropped off boxes",
  requestCredit: "Asked for a credit",
  answerCredit: "Answered a credit",
  approveStatement: "Approved pay day",
  productsChanged: "Changed products",
  productsAdded: "Added products",
  productsRemoved: "Removed products",
  credit: "Credit request or answer",
  orderUpdate: "Updated an order",
};

/** A write call in plain words: known ones from the list, others from the method name ("moveShipment" → "Move shipment"). */
export function actionText(method: string): string {
  if (ACTIONS[method]) return ACTIONS[method];
  const words = method.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Phone or computer from a browser's description; null when it was the server (no browser). */
export function deviceOf(userAgent: string | null): "phone" | "computer" | null {
  if (!userAgent || !/Mozilla/.test(userAgent)) return null;
  return /iPhone|iPad|Android|Mobile/.test(userAgent) ? "phone" : "computer";
}

/** An order-history line in plain words (the person's own lines only; "Order sent" is counted from orders). */
export function eventAction(text: string): string | null {
  if (/^Order sent/.test(text)) return null;
  if (/confirmed/.test(text)) return "confirm";
  if (/checked in/.test(text)) return "checkIn";
  if (/dropped/.test(text)) return "recordDrop";
  if (/credit/i.test(text)) return "credit";
  return "orderUpdate";
}

/** Search words worth keeping as "searched, nothing found": trimmed, lower case, at least 3 letters, short. */
export function cleanSearch(q: string): string | null {
  const s = q.trim().toLowerCase().replace(/\s+/g, " ").slice(0, activitySettings.maxSearchLength);
  return s.length >= 3 ? s : null;
}

// ── The view ───────────────────────────────────────────────────────────────

/** The Tortola day of a moment. */
const dayOf = (iso: string) => todayISO(new Date(iso));

export interface PersonView {
  userId: string;
  name: string;
  email: string;
  places: string; // "Mangia · office"
  kind: "kitchen" | "vendor" | "team";
  label: ActivityLabel;
  lastSeen: string;
  /** Active or not on each of the last 7 days, oldest first. */
  week: boolean[];
  daysActive: number; // in the range
  daysActiveEver: number;
  device: string;
  homeScreen: boolean;
  screens: { what: string; hits: number }[];
  actions: { what: string; hits: number }[];
  searchesMissed: string[];
  /** Every search in the range, with whether it found products. */
  searches: { what: string; hits: number; found: boolean }[];
  /** Times the app was open (sign-in renewals, about hourly). */
  opens: number;
  ordersPlaced: number;
  textsSent: number;
}

export interface PlaceView {
  id: string;
  name: string;
  kind: "kitchen" | "vendor";
  people: number;
  active: number;
  lastSeen: string | null;
  ordersPlaced: number; // kitchens, in the range
  received: number; // vendors, in the range (by delivery day)
  confirmed: number;
  onTime: number;
}

export interface ActivityView {
  today: string;
  days: number;
  tiles: { withAccess: number; kitchens: number; vendors: number; active: number; activeBefore: number; cameBack: number; didSomething: number };
  funnel: { label: string; count: number }[];
  labels: Record<ActivityLabel, number>;
  people: PersonView[];
  places: PlaceView[];
  screens: { what: string; hits: number }[];
  searchesMissed: { what: string; hits: number }[];
  /** Every search in the range: words, how often, who, and whether it found products. */
  searches: { what: string; hits: number; found: boolean; who: string[] }[];
}

const roleText: Record<string, string> = {
  chef: "chef", bartender: "bartender", purchasing: "purchasing", accounts: "accounts", owner: "owner", receiver: "receiving",
  vendor_admin: "office", vendor_staff: "packing", order_desk: "order desk", account_manager: "account manager", driver: "driver", admin: "admin",
};

function top(map: Map<string, number>, n = 99) {
  return [...map].map(([what, hits]) => ({ what, hits })).sort((a, b) => b.hits - a.hits || a.what.localeCompare(b.what)).slice(0, n);
}

/** Works out the Activity screen for the `days` up to and including `today` (YYYY-MM-DD, Tortola). */
export function buildActivity(input: { today: string; days: number; people: ActivityPerson[]; rows: ActivityRow[]; facts: ActivityFacts; places: ActivityPlace[] }): ActivityView {
  const { today, days, facts } = input;
  // A pause while typing ("ebi no" then "ebi nobashi") is one search: drop words the same person typed longer that day.
  const isSearch = (r: ActivityRow) => r.kind === "search" || r.kind === "search_none";
  const rows = input.rows.filter(
    (r) => !isSearch(r) || !input.rows.some((o) => isSearch(o) && o.userId === r.userId && o.day === r.day && o.what.length > r.what.length && o.what.startsWith(r.what)),
  );
  const from = addDays(today, -(days - 1));
  const prevFrom = addDays(from, -days);
  const weekFrom = addDays(today, -6);
  const inRange = (d: string) => d >= from && d <= today;
  // MarketBVI's own team (admins, desk, driver) is not who we are trying to understand: left out of the counts,
  // also when they hold a kitchen or vendor role to test with.
  const people = input.people.filter((p) => !p.roles.some((r) => r.place?.kind === "team") && p.roles.some((r) => r.place));

  // Active days per person: recorded days + the days the sign-in record and real actions show.
  const active = new Map<string, Set<string>>();
  const mark = (u: string | null, d: string) => {
    if (!u) return;
    if (!active.has(u)) active.set(u, new Set());
    active.get(u)!.add(d);
  };
  for (const r of rows) mark(r.userId, r.day);
  for (const p of people) {
    mark(p.userId, dayOf(p.firstSeen));
    mark(p.userId, dayOf(p.lastSeen));
  }
  for (const o of facts.ordersPlaced) mark(o.userId, dayOf(o.at));
  for (const c of facts.productChanges) mark(c.userId, dayOf(c.at));
  for (const a of facts.appOpens ?? []) mark(a.userId, dayOf(a.at));
  // Order history lines are signed with a name: match it to the person (the team signs "MarketBVI · …").
  const byName = new Map(people.map((p) => [p.name.trim().toLowerCase(), p.userId]));
  const events = (facts.orderEvents ?? [])
    .map((e) => ({ userId: byName.get(e.who.trim().toLowerCase()) ?? null, at: e.at, action: eventAction(e.text) }))
    .filter((e): e is { userId: string; at: string; action: string } => !!e.userId && !!e.action);
  for (const e of events) mark(e.userId, dayOf(e.at));

  const did = new Set<string>([
    ...rows.filter((r) => r.kind === "action").map((r) => r.userId),
    ...facts.ordersPlaced.map((o) => o.userId).filter((u): u is string => !!u),
    ...facts.productChanges.map((c) => c.userId).filter((u): u is string => !!u),
    ...events.map((e) => e.userId),
  ]);

  const view: PersonView[] = people.map((p) => {
    const set = active.get(p.userId) ?? new Set<string>();
    const mine = rows.filter((r) => r.userId === p.userId);
    const recent = mine.filter((r) => inRange(r.day));
    const opens = (facts.appOpens ?? []).filter((a) => a.userId === p.userId);
    const lastSeen = [p.lastSeen, ...mine.map((r) => r.lastAt), ...opens.map((a) => a.at)].sort().at(-1)!;
    const lastDay = dayOf(lastSeen);
    const week = Array.from({ length: 7 }, (_, i) => set.has(addDays(today, i - 6)));
    const weekDays = [...set].filter((d) => d >= weekFrom && d <= today).length;
    const label: ActivityLabel =
      weekDays >= activitySettings.hookedDays ? "hooked"
      : set.size <= 1 && lastDay < addDays(today, -activitySettings.newGraceDays) ? "gone"
      : lastDay < addDays(today, -activitySettings.quietAfterDays) ? "quiet"
      : "exploring";
    const sum = (kind: ActivityKind) => {
      const m = new Map<string, number>();
      for (const r of recent.filter((r) => r.kind === kind)) m.set(r.what, (m.get(r.what) ?? 0) + r.hits);
      return m;
    };
    const devices = new Set([...mine.map((r) => r.device), ...opens.map((a) => a.device)].filter(Boolean));
    const placed = facts.ordersPlaced.filter((o) => o.userId === p.userId && inRange(dayOf(o.at))).length;
    const actions = sum("action");
    if (placed && !actions.has("placeOrder")) actions.set("placeOrder", placed);
    for (const c of facts.productChanges.filter((c) => c.userId === p.userId && inRange(dayOf(c.at)))) {
      const k = c.kind === "added" ? "productsAdded" : c.kind === "removed" ? "productsRemoved" : "productsChanged";
      actions.set(k, (actions.get(k) ?? 0) + 1);
    }
    // Order history before recording started (20/12): only where the app didn't write the action itself that day.
    const recorded = new Set(recent.filter((r) => r.kind === "action").map((r) => r.day));
    for (const e of events.filter((e) => e.userId === p.userId && inRange(dayOf(e.at)) && !recorded.has(dayOf(e.at)))) actions.set(e.action, (actions.get(e.action) ?? 0) + 1);
    const found = sum("search");
    const missedHere = sum("search_none");
    const kinds = new Set(p.roles.map((r) => r.place?.kind).filter(Boolean));
    return {
      userId: p.userId,
      name: p.name || p.email,
      email: p.email,
      places: p.roles.filter((r) => r.place && r.place.kind !== "team").map((r) => `${r.place!.name} · ${roleText[r.role] ?? r.role}`).join(", "),
      kind: kinds.has("kitchen") ? "kitchen" : "vendor",
      label,
      lastSeen,
      week,
      daysActive: [...set].filter(inRange).length,
      daysActiveEver: set.size,
      device: devices.size === 0 ? "Not known yet" : devices.size > 1 ? "Phone and computer" : devices.has("phone") ? "Phone" : "Computer",
      homeScreen: mine.some((r) => r.standalone),
      screens: top(sum("screen"), 6),
      actions: top(actions).map((a) => ({ what: actionText(a.what), hits: a.hits })),
      searchesMissed: top(missedHere, 8).map((s) => s.what),
      searches: [...top(found).map((s) => ({ ...s, found: true })), ...top(missedHere).map((s) => ({ ...s, found: false }))].sort((a, b) => b.hits - a.hits || a.what.localeCompare(b.what)),
      opens: opens.filter((a) => inRange(dayOf(a.at))).length,
      ordersPlaced: placed,
      textsSent: facts.textsSent.filter((t) => t.userId === p.userId && inRange(dayOf(t.at))).length,
    };
  });
  view.sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));

  const activeIn = (u: string, a: string, b: string) => [...(active.get(u) ?? [])].some((d) => d >= a && d <= b);
  const ids = people.map((p) => p.userId);
  const cameBack = ids.filter((u) => (active.get(u)?.size ?? 0) >= 2).length;
  const didSomething = ids.filter((u) => did.has(u)).length;
  const regular = view.filter((v) => v.label === "hooked").length;

  const placeList = input.places.filter((pl): pl is ActivityPlace & { kind: "kitchen" | "vendor" } => pl.kind !== "team");
  const places: PlaceView[] = placeList
    .map((pl) => {
      const members = people.filter((p) => p.roles.some((r) => r.place?.id === pl.id && r.place.kind === pl.kind));
      const seen = view.filter((v) => members.some((m) => m.userId === v.userId)).map((v) => v.lastSeen).sort();
      // Counted on the day the vendor had to answer (the order day), so orders for next week show up now.
      const vos = facts.vendorOrders.filter((v) => pl.kind === "vendor" && v.vendorId === pl.id && inRange(dayOf(v.confirmBy)) && v.status !== "cancelled");
      const confirmed = vos.filter((v) => v.confirmedAt);
      return {
        id: pl.id,
        name: pl.name,
        kind: pl.kind,
        people: members.length,
        active: members.filter((m) => activeIn(m.userId, from, today)).length,
        lastSeen: seen.at(-1) ?? null,
        ordersPlaced: pl.kind === "kitchen" ? facts.ordersPlaced.filter((o) => o.propertyId === pl.id && inRange(dayOf(o.at))).length : 0,
        received: vos.length,
        confirmed: confirmed.length,
        onTime: confirmed.filter((v) => v.confirmedAt! <= v.confirmBy).length,
      };
    })
    .filter((pl) => pl.people > 0 || pl.ordersPlaced > 0 || pl.received > 0)
    .sort((a, b) => (b.lastSeen ?? "").localeCompare(a.lastSeen ?? "") || a.name.localeCompare(b.name));

  const allScreens = new Map<string, number>();
  const allMissed = new Map<string, number>();
  const allSearches = new Map<string, { what: string; hits: number; found: boolean; who: Set<string> }>();
  const counted = new Set(ids);
  const nameOf = new Map(people.map((p) => [p.userId, p.name || p.email]));
  for (const r of rows.filter((r) => inRange(r.day) && counted.has(r.userId))) {
    if (r.kind === "screen") allScreens.set(r.what, (allScreens.get(r.what) ?? 0) + r.hits);
    if (r.kind === "search_none") allMissed.set(r.what, (allMissed.get(r.what) ?? 0) + r.hits);
    if (r.kind === "search" || r.kind === "search_none") {
      const key = `${r.kind}:${r.what}`;
      const s = allSearches.get(key) ?? { what: r.what, hits: 0, found: r.kind === "search", who: new Set<string>() };
      s.hits += r.hits;
      s.who.add(nameOf.get(r.userId)!);
      allSearches.set(key, s);
    }
  }

  const labels: Record<ActivityLabel, number> = { hooked: 0, exploring: 0, quiet: 0, gone: 0 };
  for (const v of view) labels[v.label]++;

  return {
    today,
    days,
    tiles: {
      withAccess: people.length,
      kitchens: view.filter((v) => v.kind === "kitchen").length,
      vendors: view.filter((v) => v.kind === "vendor").length,
      active: ids.filter((u) => activeIn(u, from, today)).length,
      activeBefore: ids.filter((u) => activeIn(u, prevFrom, addDays(from, -1))).length,
      cameBack,
      didSomething,
    },
    funnel: [
      { label: "Has access", count: people.length },
      { label: "Came back", count: cameBack },
      { label: "Did something real", count: didSomething },
      { label: "Hooked", count: regular },
    ],
    labels,
    people: view,
    places,
    screens: top(allScreens, 8),
    searchesMissed: top(allMissed, 10),
    searches: [...allSearches.values()]
      .map((s) => ({ ...s, who: [...s.who].sort() }))
      .sort((a, b) => b.hits - a.hits || Number(a.found) - Number(b.found) || a.what.localeCompare(b.what))
      .slice(0, 30),
  };
}
