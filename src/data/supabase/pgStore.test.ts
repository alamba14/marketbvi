// The same month-long scenario runs on the demo store and on Postgres; the results must be identical.
import { afterAll, describe, expect, it, vi } from "vitest";
import { draftConfirmation } from "@/domain/confirm";
import { demoCards, mockProcessor } from "../mock/cardProcessor";
import { products, properties, vendors } from "../mock/seed";
import { createMarketService, type MarketService } from "../core/service";
import type { DB, Store } from "../core/store";
import { pgStore } from "./pgStore";
import { answerSettings } from "@/domain/settings";

// The month scenario still covers "Find elsewhere" (off for the pilot, founder 8/12; kept for later).
answerSettings.findElsewhere = true;
afterAll(() => {
  answerSettings.findElsewhere = false;
});
import { freshDb } from "./testDb";

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

const catalog = { properties, vendors, products };

function memoryStore(): Store {
  let db: DB = {
    nextOrderNo: 3001, orders: [], vendorOrders: [], problems: [], cardCharges: [], payRuns: [],
    cards: Object.fromEntries(properties.map((p) => [p.id, p.id === "cocomaya" ? demoCards.declining : demoCards.good])),
  };
  return {
    async load() {
      return structuredClone(db);
    },
    async commit(_b, after) {
      db = structuredClone(after);
    },
    async nextOrderNo(d) {
      return d.nextOrderNo;
    },
  };
}

async function scenario(svc: MarketService) {
  const actor = { who: "Chef Marco" };
  vi.setSystemTime(new Date("2026-11-30T16:00:00Z"));
  const { vendorOrders } = await svc.placeOrder(
    { propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "gf-mahi-frozen", qty: 2 }, { productId: "gf-lamb", qty: 6 }, { productId: "fd-croissant", qty: 3 }], notes: { riteway: "Ripe please" } },
    "Chef Marco",
  );
  await svc.placeOrder({ propertyId: "cocomaya", deliveryDate: "2026-12-01", lines: [{ productId: "rw-tomatoes", qty: 2 }], notes: {} }, "Chef Luis");
  const rw = vendorOrders.find((v) => v.vendorId === "riteway")!;
  const gf = vendorOrders.find((v) => v.vendorId === "gourmet-foods")!;
  const fd = vendorOrders.find((v) => v.vendorId === "french-deli")!;

  const gin = draftConfirmation(gf);
  gin.lines[gf.lines[0].id] = { qtyConfirmed: 1, change: null }; // short
  gin.lines[gf.lines[1].id] = { qtyConfirmed: 6, change: { kind: "price", newPrice: 19.75, reason: "New shipment" } };
  gin.boxesPacked = 2;
  await svc.confirmVendorOrder("gourmet-foods", gf.id, gin, { who: "GF office" });
  const fin = draftConfirmation(fd);
  fin.newDayOffer = "2026-12-03";
  await svc.confirmVendorOrder("french-deli", fd.id, fin, { who: "MarketBVI · Kay", onBehalfOf: "The French Deli" });
  const rin = draftConfirmation(rw);
  rin.boxesPacked = 1;
  rin.heavyBoxesPacked = 1;
  await svc.confirmVendorOrder("riteway", rw.id, rin, { who: "RW" });
  const coco = (await svc.listVendorOrders("riteway")).find((v) => v.propertyId === "cocomaya")!;
  await svc.confirmVendorOrder("riteway", coco.id, draftConfirmation(coco), { who: "RW" }); // declining card → failed charge

  await svc.answerChange("saba-rock", gf.id, { lineId: gf.lines[0].id, choice: "find_elsewhere", productId: "rw-mahi", qty: 10 }, actor);
  await svc.answerChange("saba-rock", gf.id, { lineId: gf.lines[1].id, choice: "accept" }, actor);
  await svc.answerChange("saba-rock", fd.id, { day: true, choice: "accept" }, actor);
  const rw2 = (await svc.getVendorOrder("riteway", rw.id))!;
  await svc.confirmVendorOrder("riteway", rw2.id, { ...draftConfirmation(rw2), boxesPacked: 2, heavyBoxesPacked: 1 }, { who: "RW" });
  await svc.remindVendor(rw.id, { who: "Kay" });
  // The order desk moves The French Deli: backup sailing, then the day after (charges must not double).
  await svc.moveShipment(fd.id, { kind: "sailing", to: "backupRoadTown" }, { who: "Kay" });
  await svc.moveShipment(fd.id, { kind: "next_day" }, { who: "Kay" });

  for (const stage of ["dropped", "departed", "collected", "handed_over"] as const) {
    await svc.recordCheckpoints([{ vendorOrderId: rw.id, stage, count: 2, receiver: "Ana", photo: "data:image/jpeg;base64,AA" }], { who: "x" });
    await svc.recordCheckpoints([{ vendorOrderId: gf.id, stage, count: stage === "dropped" ? 1 : 1, receiver: "Ana" }], { who: "x" }); // 1 of 2 → one problem
  }
  await svc.reportNoBoat("saba-rock", "2026-12-01", { who: "Driver" });
  const problems = await svc.listProblems();
  await svc.sortProblem(problems.find((p) => p.kind === "no_boat")!.id, "Boat came at 12:05", { who: "Kay" });

  vi.setSystemTime(new Date("2026-12-01T16:30:00Z"));
  const rwNow = (await svc.getVendorOrder("riteway", rw.id))!;
  const done = await svc.checkIn("saba-rock", rw.id, { boxes: 2, signedBy: "Marco", tempF: 36, lines: rwNow.lines.map((l, i) => (i === 0 ? { lineId: l.id, result: "problem" as const, reason: "damaged" as const, qty: 1, photo: "data:x", note: "Crushed" } : { lineId: l.id, result: "ok" as const })) }, actor);
  await svc.answerCredit("riteway", rw.id, done.credits[0].id, "approved", { who: "RW" });
  const gfNow = (await svc.getVendorOrder("gourmet-foods", gf.id))!;
  const gfDone = await svc.checkIn("saba-rock", gf.id, { boxes: 1, signedBy: "Marco", lines: gfNow.lines.filter((l) => l.qtyConfirmed).map((l, i) => (i === 0 ? { lineId: l.id, result: "problem" as const, reason: "too_warm" as const, qty: 1, photo: "data:y" } : { lineId: l.id, result: "ok" as const })) }, actor);
  await svc.answerCredit("gourmet-foods", gf.id, gfDone.credits[0].id, "disputed", { who: "GF" }, "Frozen at our door");

  await svc.runDueJobs(new Date("2026-12-04T17:00:00Z")); // 48 h auto-accept, retries, 9:30 charges
  vi.setSystemTime(new Date("2026-12-07T14:00:00Z"));
  await svc.runAdjustments({ who: "MarketBVI · weekly adjustment" });
  await svc.setCard("cocomaya", demoCards.good, { who: "Owner" });
  const failed = (await svc.listCardCharges("cocomaya")).find((c) => c.status === "failed");
  if (failed) await svc.retryCharge(failed.id, { who: "Kay" });

  vi.setSystemTime(new Date("2027-01-04T14:00:00Z"));
  const run = await svc.approvePaymentRun("saba-rock", "2026-12", { who: "Kim, accounts" });
  await svc.markRunSent("saba-rock", run.id, { who: "Kim" });
  await svc.markReceived("riteway", run.id, { who: "RW" });
  await svc.decideCredit(gf.id, gfDone.credits[0].id, "rejected", { who: "Kay" });
  await svc.logOrderEvent(rw.orderId, "Thanks!", { who: "Kay" });
}

/** Same content regardless of row order. */
function normalize(db: DB) {
  const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
  return {
    orders: byId(db.orders).map((o) => ({ ...o, vendorOrderIds: [...o.vendorOrderIds].sort() })),
    vendorOrders: byId(db.vendorOrders).map((v) => ({ ...v, lines: byId(v.lines), credits: byId(v.credits) })),
    problems: byId(db.problems),
    cardCharges: byId(db.cardCharges).map((c) => ({ ...c, processorRef: c.processorRef ? "set" : undefined })), // mock refs count up across runs
    payRuns: byId(db.payRuns).map((r) => ({ ...r, lines: [...r.lines].sort((a, b) => a.vendorId.localeCompare(b.vendorId)) })),
    cards: db.cards,
  };
}

describe("pgStore on a real Postgres", () => {
  it("a full month (all five flows) gives exactly the same data as the demo store", async () => {
    const mem = memoryStore();
    await scenario(createMarketService(mem, catalog, mockProcessor));
    const expected = normalize(await mem.load());
    const { sql } = await freshDb();
    // Same demo cards as the memory store.
    for (const p of properties) {
      const c = p.id === "cocomaya" ? demoCards.declining : demoCards.good;
      await sql.query("insert into cards_on_file (property_id, brand, last4, token) values ($1, $2, $3, $4)", [p.id, c.brand, c.last4, c.token]);
    }
    const pg = pgStore(sql);
    await scenario(createMarketService(pg, catalog, mockProcessor));
    const actual = normalize(await pg.load());

    // Sanity: the scenario really exercised everything.
    expect(expected.orders.length).toBe(2);
    expect(expected.vendorOrders.length).toBe(4); // Saba Rock ×3 (the find-elsewhere mahi joined RiteWay) + CocoMaya
    expect(expected.cardCharges.some((c) => c.kind === "adjustment")).toBe(true);
    expect(expected.payRuns.length).toBe(1);

    if (process.env.DUMP_SCENARIO) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync("/tmp/expected.json", JSON.stringify(expected, null, 1));
      writeFileSync("/tmp/actual.json", JSON.stringify(actual, null, 1));
    }
    expect(actual).toEqual(expected);
  }, 120_000);
});
