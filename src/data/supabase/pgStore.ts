// Postgres store (Supabase). Server-side only: runs with the service connection inside API
// routes, after the API has checked who the user is and what they may do (RLS still guards reads).
// Written against a tiny SQL interface so it works with any driver (and with an in-memory Postgres
// in tests). Loads the open working set; writes only changed rows, in one transaction.
import type { DB, Store } from "../core/store";
import { changedCards, changedRows } from "../core/store";
import {
  cardToRow, chargeToRow, eventToRow, orderToRow, problemToRow, rowToCard, rowToCharge, rowToOrder, rowToProblem, rowsToRun, rowsToVendorOrder, runToRows, vendorOrderToRows,
} from "./rows";

export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T>;
}

type Row = Record<string, unknown>;

/** insert … on conflict (key) do update set every other column. */
function upsertSql(table: string, row: Row, key: string[]): { text: string; params: unknown[] } {
  const cols = Object.keys(row);
  const params = cols.map((c) => row[c]);
  const updates = cols.filter((c) => !key.includes(c)).map((c) => `${c} = excluded.${c}`);
  return {
    text: `insert into ${table} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) on conflict (${key.join(", ")}) ${updates.length ? `do update set ${updates.join(", ")}` : "do nothing"}`,
    params,
  };
}

const group = (rows: Row[], key: string) => {
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(String(r[key]), [...(m.get(String(r[key])) ?? []), r]);
  return m;
};

export function pgStore(sql: Sql): Store {
  return {
    async load(): Promise<DB> {
      // Pilot scale (≈10 kitchens, ≈6 vendors): load everything. Later: only open orders + the current/last month.
      const [orders, events, vos, lines, cps, cis, cils, credits, problems, charges, cards, runs, runLines] = await Promise.all([
        sql.query("select * from orders order by placed_at desc"),
        sql.query("select * from order_events order by id"),
        sql.query("select * from vendor_orders order by id"),
        sql.query("select * from order_lines order by id"),
        sql.query("select * from box_checkpoints order by id"),
        sql.query("select * from check_ins"),
        sql.query("select * from check_in_lines"),
        sql.query("select * from credit_requests order by id"),
        sql.query("select * from problems order by created_at desc"),
        sql.query("select * from card_charges order by last_attempt_at desc"),
        sql.query("select * from cards_on_file"),
        sql.query("select * from payment_runs order by approved_at desc"),
        sql.query("select * from payment_lines"),
      ]);
      const ev = group(events, "order_id");
      const ln = group(lines, "vendor_order_id");
      const cp = group(cps, "vendor_order_id");
      const ci = new Map(cis.map((r) => [String(r.vendor_order_id), r]));
      const cil = group(cils, "vendor_order_id");
      const cr = group(credits, "vendor_order_id");
      const rl = group(runLines, "run_id");
      const vendorOrders = vos.map((v) =>
        rowsToVendorOrder({ vendorOrder: v, lines: ln.get(String(v.id)) ?? [], checkpoints: cp.get(String(v.id)) ?? [], checkIn: ci.get(String(v.id)) ?? null, checkInLines: cil.get(String(v.id)) ?? [], credits: cr.get(String(v.id)) ?? [] }),
      );
      const voIds = group(vos, "order_id");
      return {
        nextOrderNo: 0, // unused: Postgres sequence
        orders: orders.map((o) => rowToOrder(o, ev.get(String(o.id)) ?? [], (voIds.get(String(o.id)) ?? []).map((v) => String(v.id)))),
        vendorOrders,
        problems: problems.map(rowToProblem),
        cards: Object.fromEntries(cards.map((c) => [String(c.property_id), rowToCard(c)])),
        cardCharges: charges.map(rowToCharge),
        payRuns: runs.map((r) => rowsToRun(r, rl.get(String(r.id)) ?? [])),
      };
    },

    async commit(before, after) {
      await sql.transaction(async (tx) => {
        const run = async (table: string, row: Row, key: string[]) => {
          const { text, params } = upsertSql(table, row, key);
          await tx.query(text, params);
        };
        // Orders first (vendor orders reference them), then their new events (append-only).
        const oldOrders = new Map(before.orders.map((o) => [o.id, o]));
        for (const o of changedRows(before.orders, after.orders)) {
          await run("orders", orderToRow(o), ["id"]);
          const seen = oldOrders.get(o.id)?.events.length ?? 0;
          for (const e of o.events.slice(seen)) {
            const r = eventToRow(o.id, e);
            await tx.query("insert into order_events (order_id, at, who, on_behalf_of, text) values ($1, $2, $3, $4, $5)", [r.order_id, r.at, r.who, r.on_behalf_of, r.text]);
          }
        }
        for (const vo of changedRows(before.vendorOrders, after.vendorOrders)) {
          const r = vendorOrderToRows(vo);
          await run("vendor_orders", r.vendorOrder, ["id"]);
          for (const l of r.lines) await run("order_lines", l, ["id"]);
          for (const c of r.checkpoints) await run("box_checkpoints", c, ["vendor_order_id", "stage"]);
          if (r.checkIn) await run("check_ins", r.checkIn, ["vendor_order_id"]);
          for (const l of r.checkInLines) await run("check_in_lines", l, ["vendor_order_id", "line_id"]);
          for (const c of r.credits) await run("credit_requests", c, ["id"]);
        }
        for (const p of changedRows(before.problems, after.problems)) await run("problems", problemToRow(p), ["id"]);
        for (const c of changedRows(before.cardCharges, after.cardCharges)) await run("card_charges", chargeToRow(c), ["id"]);
        for (const [pid, card] of changedCards(before.cards, after.cards)) {
          if (card) await run("cards_on_file", cardToRow(pid, card), ["property_id"]);
          else await tx.query("delete from cards_on_file where property_id = $1", [pid]);
        }
        for (const r of changedRows(before.payRuns, after.payRuns)) {
          const rows = runToRows(r);
          await run("payment_runs", rows.run, ["id"]);
          for (const l of rows.lines) await run("payment_lines", l, ["run_id", "vendor_id"]);
        }
      });
    },

    async nextOrderNo() {
      const [r] = await sql.query<{ n: number | string }>("select nextval('order_no') as n");
      return Number(r.n);
    },
  };
}
