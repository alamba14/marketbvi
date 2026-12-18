// The server keeps the last snapshot (orders, vendor orders, charges …) and reads it again only when one of its
// tables changed (18/12 speed audit: every read used to ship every order, every 15 s per phone).
import { describe, expect, it } from "vitest";
import { createMarketService } from "../core/service";
import { mockProcessor } from "../mock/cardProcessor";
import { products, properties, vendors } from "../mock/seed";
import { pgStore, type Sql } from "./pgStore";
import { freshDb } from "./testDb";

/** Counts the queries that reach the database. */
function counting(sql: Sql) {
  const seen: string[] = [];
  const wrapped: Sql = {
    query: (text, params) => {
      seen.push(text);
      return sql.query(text, params);
    },
    transaction: (fn) => sql.transaction(fn),
  };
  return { sql: wrapped, seen };
}

describe("snapshot cache", () => {
  it("reuses the snapshot until any of its tables changes, and never serves stale data", async () => {
    const { sql: raw } = await freshDb();
    const { sql, seen } = counting(raw);
    const store = pgStore(sql);
    const first = await store.load();
    expect(seen.length).toBe(14); // fingerprint + 13 tables
    expect(await store.load()).toBe(first); // nothing changed: same object, one query
    expect(seen.length).toBe(15);
    expect(Object.isFrozen(first.orders)).toBe(true); // tests prove nothing changes it in place

    // Every snapshot table is watched, whoever writes to it (the service or another route).
    const svc = createMarketService(pgStore(sql), { properties, vendors, products }, mockProcessor);
    const p = properties[0];
    await raw.query("insert into cards_on_file (property_id, brand, last4, token) values ($1, 'Visa', '4242', 'tok')", [p.id]);
    expect((await svc.getCard(p.id))?.last4).toBe("4242");
    await raw.query("update cards_on_file set last4 = '1111' where property_id = $1", [p.id]);
    expect((await svc.getCard(p.id))?.last4).toBe("1111");
    await raw.query("delete from cards_on_file where property_id = $1", [p.id]);
    expect(await svc.getCard(p.id)).toBeNull();

    // A second database never gets the first one's snapshot, even with the same fingerprint.
    const other = await freshDb();
    await raw.query("insert into cards_on_file (property_id, brand, last4, token) values ($1, 'Visa', '4242', 'tok')", [p.id]);
    expect((await pgStore(raw).load()).cards[p.id]?.last4).toBe("4242");
    expect((await pgStore(other.sql).load()).cards[p.id]).toBeUndefined();
  }, 60_000);

  it("benchmark (BENCH=1): a pilot month of orders, full read vs kept snapshot", async () => {
    if (!process.env.BENCH) return;
    const { sql } = await freshDb();
    // ≈ a month of the pilot: 300 orders × 4 vendor orders × 12 lines, 10 events per order, 4 box counts per vendor order.
    const prop = "(select id from properties order by id limit 1)";
    await sql.query(`insert into orders (id, property_id, placed_by, placed_at, requested_date)
      select 'MB-' || (4000 + g), ${prop}, 'Chef Marco', now(), '2026-12-01' from generate_series(1, 300) g`);
    await sql.query(`insert into order_events (order_id, who, text)
      select 'MB-' || (4000 + g), 'Chef Marco', 'Sent to Gourmet Foods, K-Marks and TICO for Tuesday 01/12 — 12 items' from generate_series(1, 300) g, generate_series(1, 10) e`);
    await sql.query(`insert into vendor_orders (id, order_id, vendor_id, property_id, delivery_date, route, drop_point, drop_by, eta, arrives_at, est_boxes, confirm_by)
      select 'MB-' || (4000 + g) || '-' || v, 'MB-' || (4000 + g), (select id from vendors order by id limit 1), ${prop}, '2026-12-01',
        'speedys_gun_creek', 'speedys_road_town', '09:30', '13:00', 'Gun Creek', 3, now() from generate_series(1, 300) g, generate_series(1, 4) v`);
    await sql.query(`insert into order_lines (id, vendor_order_id, product_id, name, pack, unit, qty_ordered, price)
      select vo.id || '-L' || l, vo.id, (select id from products order by id limit 1), 'Mahi mahi fillet, frozen', '10 lb case', 'case', 2, 89.5
      from vendor_orders vo, generate_series(1, 12) l`);
    await sql.query(`insert into box_checkpoints (vendor_order_id, stage, count, recorded_by)
      select vo.id, s, 3, 'Driver' from vendor_orders vo, unnest(array['dropped','departed','collected','handed_over']) s`);
    const ms = async (f: () => Promise<unknown>) => {
      const t = performance.now();
      await f();
      return Math.round(performance.now() - t);
    };
    const store = pgStore(sql);
    const full = await ms(() => store.load());
    const kept = await ms(() => store.load());
    const rows = (await store.load()).vendorOrders.reduce((n, v) => n + v.lines.length + v.checkpoints.length + 1, 300 * 11);
    console.log(`${rows} rows, ${Math.round(JSON.stringify(await store.load()).length / 1024)} KB: full read ${full} ms, kept ${kept} ms`);
  }, 120_000);
});
