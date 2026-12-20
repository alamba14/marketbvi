// Activity (server only): write visits and actions down, and load everything the admin screen works out.
import type { Sql } from "@/data/supabase/pgStore";
import { todayISO, addDays } from "@/domain/dates";
import { deviceOf, type ActivityFacts, type ActivityKind, type ActivityPerson, type ActivityPlace, type ActivityRow } from "@/domain/activity";

export interface Visit {
  userId: string;
  kind: ActivityKind;
  what: string;
  device?: "phone" | "computer" | null;
  standalone?: boolean;
  now?: Date;
}

/** Adds one to today's row for this person and thing (or starts it). Never throws: activity must not break the app. */
export async function recordActivity(sql: Sql, v: Visit): Promise<void> {
  try {
    const now = v.now ?? new Date();
    await sql.query(
      `insert into activity (user_id, day, kind, what, device, standalone, first_at, last_at)
       values ($1, $2, $3, $4, $5, $6, $7, $7)
       on conflict (user_id, day, kind, what) do update set
         hits = activity.hits + 1, last_at = excluded.last_at,
         device = coalesce(excluded.device, activity.device),
         standalone = activity.standalone or excluded.standalone`,
      [v.userId, todayISO(now), v.kind, v.what.slice(0, 80), v.device ?? null, !!v.standalone, now.toISOString()],
    );
  } catch {
    // e.g. the table isn't there yet: the app carries on.
  }
}

const iso = (d: string | Date | null) => (d == null ? null : d instanceof Date ? d.toISOString() : new Date(d).toISOString());
const day = (d: string | Date) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/** Everything the Activity screen needs for the last `days` (plus the same span before, and everyone's history of days). */
export async function loadActivity(sql: Sql, days: number, now = new Date()) {
  const today = todayISO(now);
  const since = addDays(today, -(2 * days + 7));
  // Supabase's own sign-in tables (not in the test database): each renewal of a sign-in is a moment the app was open.
  const optional = <T,>(q: Promise<T[]>) => q.catch(() => [] as T[]);
  const [people, members, props, vends, rows, orders, vos, changes, texts, opens, events] = await Promise.all([
    sql.query<{ user_id: string; email: string; name: string; first_seen: Date; last_seen: Date }>("select user_id, email, name, first_seen, last_seen from people"),
    sql.query<{ user_id: string; role: string; property_id: string | null; vendor_id: string | null }>("select user_id, role, property_id, vendor_id from memberships"),
    sql.query<{ id: string; name: string }>("select id, name from properties"),
    sql.query<{ id: string; name: string }>("select id, name from vendors"),
    sql.query<{ user_id: string; day: Date | string; kind: ActivityKind; what: string; hits: number; last_at: Date; device: string | null; standalone: boolean }>(
      "select user_id, day, kind, what, hits, last_at, device, standalone from activity",
    ),
    sql.query<{ placed_by_user: string | null; property_id: string; placed_at: Date }>("select placed_by_user, property_id, placed_at from orders where placed_at >= $1", [since]),
    sql.query<{ vendor_id: string; confirmed_at: Date | null; confirm_by: Date; delivery_date: Date | string; status: string }>(
      "select vendor_id, confirmed_at, confirm_by, delivery_date, status from vendor_orders where delivery_date >= $1",
      [since],
    ),
    sql.query<{ by_user: string | null; vendor_id: string; at: Date; kind: string }>("select by_user, vendor_id, at, kind from product_changes"),
    sql.query<{ user_id: string | null; created_at: Date }>("select user_id, created_at from alerts where created_at >= $1 and status <> 'failed'", [since]),
    optional(
      sql.query<{ user_id: string; at: Date; user_agent: string | null }>(
        `select r.user_id::text as user_id, r.created_at as at, s.user_agent
         from auth.refresh_tokens r left join auth.sessions s on s.id = r.session_id
         where r.created_at >= $1`,
        [since],
      ),
    ),
    sql.query<{ who: string; at: Date; text: string }>("select who, at, text from order_events where at >= $1", [since]),
  ]);
  // A session refreshed by the server has no browser; use the browser the same person signed in with, if any.
  const knownDevice = new Map<string, "phone" | "computer">();
  for (const o of opens) {
    const d = deviceOf(o.user_agent);
    if (d) knownDevice.set(o.user_id, d);
  }
  const place = new Map<string, ActivityPlace>([
    ...props.map((p) => [`p:${p.id}`, { id: p.id, name: p.name, kind: "kitchen" as const }] as const),
    ...vends.map((v) => [`v:${v.id}`, { id: v.id, name: v.name, kind: "vendor" as const }] as const),
  ]);
  const team: ActivityPlace = { id: "marketbvi", name: "MarketBVI", kind: "team" };
  const persons: ActivityPerson[] = people.map((p) => ({
    userId: p.user_id,
    name: p.name,
    email: p.email,
    firstSeen: iso(p.first_seen)!,
    lastSeen: iso(p.last_seen)!,
    roles: members
      .filter((m) => m.user_id === p.user_id)
      .map((m) => ({ role: m.role, place: m.property_id ? place.get(`p:${m.property_id}`) ?? null : m.vendor_id ? place.get(`v:${m.vendor_id}`) ?? null : team })),
  }));
  const activity: ActivityRow[] = rows.map((r) => ({
    userId: r.user_id,
    day: day(r.day),
    kind: r.kind,
    what: r.what,
    hits: Number(r.hits),
    lastAt: iso(r.last_at)!,
    device: r.device,
    standalone: !!r.standalone,
  }));
  const facts: ActivityFacts = {
    ordersPlaced: orders.map((o) => ({ userId: o.placed_by_user, propertyId: o.property_id, at: iso(o.placed_at)! })),
    vendorOrders: vos.map((v) => ({ vendorId: v.vendor_id, confirmedAt: iso(v.confirmed_at), confirmBy: iso(v.confirm_by)!, deliveryDate: day(v.delivery_date), status: v.status })),
    productChanges: changes.map((c) => ({ userId: c.by_user, vendorId: c.vendor_id, at: iso(c.at)!, kind: c.kind })),
    textsSent: texts.map((t) => ({ userId: t.user_id, at: iso(t.created_at)! })),
    appOpens: opens.map((o) => ({ userId: o.user_id, at: iso(o.at)!, device: deviceOf(o.user_agent) ?? knownDevice.get(o.user_id) ?? null })),
    orderEvents: events.map((e) => ({ who: e.who, at: iso(e.at)!, text: e.text })),
  };
  return { today, people: persons, rows: activity, facts, places: [...place.values()] };
}
