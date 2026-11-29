import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { draftConfirmation } from "@/domain/confirm";
import { autoAcceptInput } from "@/domain/delivery";
import type { DB } from "../core/store";
import { mockRepo, localStore } from "../mock/mockRepo";
import { pgStore, type Sql } from "./pgStore";
import { chargeToRow, orderToRow, problemToRow, rowToCharge, rowToOrder, rowToProblem, rowsToRun, rowsToVendorOrder, runToRows, vendorOrderToRows, eventToRow } from "./rows";

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

/** What a Postgres driver hands back: numerics as strings, times with seconds, jsonb as objects. */
function asFromPg(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => {
      if (typeof v === "number" && !Number.isInteger(v)) return [k, v.toFixed(2)];
      if (typeof v === "string" && /^\d\d:\d\d$/.test(v)) return [k, `${v}:00`];
      if (typeof v === "string" && (v.startsWith("{") || v.startsWith("["))) return [k, JSON.parse(v)];
      return [k, v];
    }),
  );
}

let db: DB;
beforeAll(async () => {
  // A month in the life of one order: changes, answers, a new day, delivery, check-in, credits, charges, pay run.
  vi.setSystemTime(new Date("2026-11-30T16:00:00Z"));
  await mockRepo.resetDemo();
  const { vendorOrders } = await mockRepo.placeOrder(
    { propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "gf-mahi-frozen", qty: 2 }, { productId: "gf-lamb", qty: 6 }, { productId: "fd-croissant", qty: 3 }], notes: { riteway: "Ripe please" } },
    "Chef Marco",
  );
  const rw = vendorOrders.find((v) => v.vendorId === "riteway")!;
  const gf = vendorOrders.find((v) => v.vendorId === "gourmet-foods")!;
  const fd = vendorOrders.find((v) => v.vendorId === "french-deli")!;
  const gin = draftConfirmation(gf);
  gin.lines[gf.lines[0].id] = { qtyConfirmed: 0, change: { kind: "swap", productId: "gf-shrimp", name: "Shrimp 16/20, frozen", pack: "Case 10 lb", unit: "case", qty: 1, price: 145, reason: "Boat late" } };
  gin.lines[gf.lines[1].id] = { qtyConfirmed: 6, change: { kind: "price", newPrice: 19.75 } };
  gin.boxesPacked = 2;
  await mockRepo.confirmVendorOrder("gourmet-foods", gf.id, gin, { who: "GF" });
  const fin = draftConfirmation(fd);
  fin.newDayOffer = "2026-12-03";
  await mockRepo.confirmVendorOrder("french-deli", fd.id, fin, { who: "FD" });
  const rin = draftConfirmation(rw);
  rin.boxesPacked = 1;
  rin.heavyBoxesPacked = 1;
  rin.vendorNote = "Last 2 cases";
  await mockRepo.confirmVendorOrder("riteway", rw.id, rin, { who: "RW" });
  await mockRepo.answerChange("saba-rock", gf.id, { lineId: gf.lines[0].id, choice: "accept" }, { who: "Chef" });
  await mockRepo.answerChange("saba-rock", gf.id, { lineId: gf.lines[1].id, choice: "dont_send" }, { who: "Chef" });
  await mockRepo.answerChange("saba-rock", fd.id, { day: true, choice: "accept" }, { who: "Chef" });
  for (const stage of ["dropped", "departed", "collected", "handed_over"] as const) await mockRepo.recordCheckpoints([{ vendorOrderId: rw.id, stage, count: 1, receiver: "Ana", photo: "data:image/jpeg;base64,AA", tempF: stage === "handed_over" ? 38.5 : undefined }], { who: "x" });
  const cur = (await mockRepo.getVendorOrder("riteway", rw.id))!;
  const done = await mockRepo.checkIn("saba-rock", rw.id, { boxes: 1, signedBy: "Marco", tempF: 36, lines: [{ lineId: cur.lines[0].id, result: "problem", reason: "damaged", qty: 1, note: "Crushed", photo: "data:x" }] }, { who: "Chef" });
  await mockRepo.answerCredit("riteway", rw.id, done.credits[0].id, "disputed", { who: "RW" }, "Fine when dropped");
  await mockRepo.reportNoBoat("saba-rock", "2026-12-01", { who: "Driver" });
  await mockRepo.setCard("leverick-bay", null, { who: "x" });
  void autoAcceptInput;
  vi.setSystemTime(new Date("2027-01-04T14:00:00Z"));
  await mockRepo.approvePaymentRun("saba-rock", "2026-12", { who: "Kim" });
  db = await localStore.load();
});

describe("rows ⇄ domain round trip (nothing lost on the way to Postgres)", () => {
  it("covers a rich data set", () => {
    expect(db.vendorOrders.length).toBe(3);
    expect(db.cardCharges.length).toBeGreaterThan(0);
    expect(db.payRuns.length).toBe(1);
    expect(db.problems.length).toBeGreaterThan(0);
  });

  it("vendor orders with lines, changes, answers, checkpoints, check-in and credits", () => {
    for (const vo of db.vendorOrders) {
      const r = vendorOrderToRows(vo);
      const back = rowsToVendorOrder({
        vendorOrder: asFromPg(r.vendorOrder), lines: r.lines.map(asFromPg), checkpoints: r.checkpoints.map(asFromPg),
        checkIn: r.checkIn && asFromPg(r.checkIn), checkInLines: r.checkInLines.map(asFromPg), credits: r.credits.map(asFromPg),
      });
      expect(back).toEqual(vo);
    }
  });

  it("orders with their events", () => {
    for (const o of db.orders) {
      const back = rowToOrder(asFromPg(orderToRow(o)), o.events.map((e) => asFromPg(eventToRow(o.id, e))), o.vendorOrderIds);
      expect(back).toEqual(o);
    }
  });

  it("problems, card charges and pay runs", () => {
    for (const p of db.problems) expect(rowToProblem(asFromPg(problemToRow(p)))).toEqual(p);
    for (const c of db.cardCharges) expect(rowToCharge(asFromPg(chargeToRow(c)))).toEqual(c);
    for (const r of db.payRuns) {
      const rows = runToRows(r);
      expect(rowsToRun(asFromPg(rows.run), rows.lines.map(asFromPg))).toEqual(r);
    }
  });
});

describe("pgStore.commit writes only what changed, in one transaction", () => {
  it("one confirmation → one vendor order (with its lines), its order and the new events", async () => {
    const statements: string[] = [];
    let transactions = 0;
    const sql: Sql = {
      async query(text) {
        statements.push(text);
        return [];
      },
      async transaction(fn) {
        transactions++;
        return fn(sql);
      },
    };
    const before = db;
    const vo = before.vendorOrders[0];
    const after: DB = {
      ...before,
      vendorOrders: before.vendorOrders.map((v) => (v.id === vo.id ? { ...v, vendorNote: "changed" } : v)),
      orders: before.orders.map((o) => (o.id === vo.orderId ? { ...o, events: [...o.events, { at: "2027-01-04T14:00:00.000Z", who: "x", text: "note" }] } : o)),
    };
    await pgStore(sql).commit(before, after);
    expect(transactions).toBe(1);
    const tables = statements.map((s) => s.match(/^insert into (\w+)/)?.[1]);
    expect(tables.filter((t) => t === "vendor_orders")).toHaveLength(1);
    expect(tables.filter((t) => t === "orders")).toHaveLength(1);
    expect(tables.filter((t) => t === "order_events")).toHaveLength(1); // only the new event
    expect(tables).not.toContain("card_charges");
    expect(tables).not.toContain("payment_runs");
  });
});
