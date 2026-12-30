import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { localStore, mockRepo } from "../data/mock/mockRepo";
import { properties, vendors } from "../data/mock/seed";
import type { Vendor } from "./types";
import { alertsDue, normalizePhone, type AlertIntent } from "./alerts";
import { draftConfirmation } from "./confirm";

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

const sent = new Set<string>();
async function due(at: string): Promise<AlertIntent[]> {
  vi.setSystemTime(new Date(at));
  const db = await localStore.load();
  const out = alertsDue({ now: new Date(at), ...db, properties, vendors }, sent);
  out.forEach((a) => a.keys.forEach((k) => sent.add(k))); // as the server records them
  return out;
}
const kinds = (xs: AlertIntent[]) => xs.map((a) => a.kind);

let voId = "";
let orderId = "";
beforeEach(async () => {
  sent.clear();
  await mockRepo.resetDemo();
  vi.setSystemTime(new Date("2026-11-30T13:00:00Z")); // Mon 9:00 Tortola
  const { order, vendorOrders } = await mockRepo.placeOrder(
    { propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }, { productId: "rw-mahi", qty: 10 }], notes: {} },
    "Chef Marco",
  );
  orderId = order.id;
  voId = vendorOrders[0].id;
});

describe("text alerts", () => {
  it("tells the vendor about a new order once, with the link", async () => {
    const all = await due("2026-11-30T13:05:00Z");
    expect(kinds(all).sort()).toEqual(["desk_new_order", "new_order", "order_placed"]); // and the kitchen's receipt, and the order desk (29/12)
    const a = all.find((x) => x.kind === "new_order")!;
    expect(a).toMatchObject({ kind: "new_order", to: { kind: "vendor", vendorId: "riteway" } });
    expect(a.text).toContain(voId);
    expect(a.text).toContain("marketbvi.vercel.app/vendor");
    expect(await due("2026-11-30T13:10:00Z")).toEqual([]);
  });

  it("waits for the morning and never texts at night", async () => {
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z"));
    expect(await due("2026-12-01T03:00:00Z")).toEqual([]); // 11 pm
    sent.clear();
    expect(kinds(await due("2026-11-30T22:00:00Z"))).toContain("new_order"); // 6 pm
  });

  it("reminds an unconfirmed vendor at 12 pm, then the kitchen about changes and at 2:30 pm", async () => {
    await due("2026-11-30T13:05:00Z");
    expect(kinds(await due("2026-11-30T16:05:00Z"))).toEqual(["confirm_reminder"]); // 12:05 pm
    const vo = (await mockRepo.getVendorOrder("riteway", voId))!;
    const input = draftConfirmation(vo);
    input.lines[vo.lines[0].id] = { qtyConfirmed: 1, change: null }; // short the limes
    input.boxesPacked = 2;
    await mockRepo.confirmVendorOrder("riteway", voId, input, { who: "RiteWay" });
    const [c] = await due("2026-11-30T16:30:00Z");
    expect(c).toMatchObject({ kind: "changes", to: { kind: "property", propertyId: "saba-rock" } });
    expect(c.text).toContain("RiteWay 1 change");
    expect(c.text).toContain(`/buyer/orders/${orderId}`);
    expect(kinds(await due("2026-11-30T18:35:00Z"))).toEqual(["changes_reminder"]); // 2:35 pm
    expect(await due("2026-11-30T18:50:00Z")).toEqual([]);
  });

  it("follows the boxes: on the way, at Gun Creek, then the order desk on a count problem", async () => {
    const vo = (await mockRepo.getVendorOrder("riteway", voId))!;
    const input = draftConfirmation(vo);
    input.boxesPacked = 3;
    await mockRepo.confirmVendorOrder("riteway", voId, input, { who: "RiteWay" });
    await due("2026-11-30T20:00:00Z");
    vi.setSystemTime(new Date("2026-12-01T14:00:00Z"));
    await mockRepo.recordCheckpoints([{ vendorOrderId: voId, stage: "dropped", count: 3 }], { who: "RiteWay" }, { vendorId: "riteway" });
    await mockRepo.recordCheckpoints([{ vendorOrderId: voId, stage: "departed", count: 3 }], { who: "Desk" });
    const [w] = await due("2026-12-01T14:45:00Z");
    expect(w.kind).toBe("on_the_way");
    expect(w.text).toContain("3 boxes for Saba Rock");
    vi.setSystemTime(new Date("2026-12-01T15:20:00Z"));
    await mockRepo.recordCheckpoints([{ vendorOrderId: voId, stage: "collected", count: 3 }], { who: "Driver" });
    vi.setSystemTime(new Date("2026-12-01T15:50:00Z"));
    await mockRepo.recordCheckpoints([{ vendorOrderId: voId, stage: "handed_over", count: 2, receiver: "Capt. Joe" }], { who: "Driver" });
    const out = await due("2026-12-01T15:55:00Z");
    expect(kinds(out).sort()).toEqual(["at_gun_creek", "problem"]);
    expect(out.find((a) => a.kind === "at_gun_creek")!.text).toContain("handed to Capt. Joe at Gun Creek, 11:50 am");
    expect(out.find((a) => a.kind === "problem")!.to).toEqual({ kind: "team" });
  });
});

describe("driver's morning text (founder, 4/12)", () => {
  it("lists the day's Gun Creek run once, before the 10:40 sailing", async () => {
    const vo = (await mockRepo.getVendorOrder("riteway", voId))!;
    const input = draftConfirmation(vo);
    input.boxesPacked = 3;
    vi.setSystemTime(new Date("2026-11-30T20:00:00Z"));
    await mockRepo.confirmVendorOrder("riteway", voId, input, { who: "RiteWay" });
    await due("2026-11-30T20:05:00Z");
    const [d] = (await due("2026-12-01T11:00:00Z")).filter((a) => a.kind === "driver_run"); // 7 am delivery day
    expect(d.to).toEqual({ kind: "drivers" });
    expect(d.text).toContain("Saba Rock 3 boxes (RiteWay)");
    expect((await due("2026-12-01T12:00:00Z")).some((a) => a.kind === "driver_run")).toBe(false); // once
  });

  it("leaves the rehearsal (test) kitchen's boxes out of the drivers' text", async () => {
    const vo = (await mockRepo.getVendorOrder("riteway", voId))!;
    const input = draftConfirmation(vo);
    input.boxesPacked = 3;
    vi.setSystemTime(new Date("2026-11-30T20:00:00Z"));
    await mockRepo.confirmVendorOrder("riteway", voId, input, { who: "RiteWay" });
    const at = "2026-12-01T11:00:00Z";
    vi.setSystemTime(new Date(at));
    const db = await localStore.load();
    const testKitchens = properties.map((p) => (p.id === "saba-rock" ? { ...p, test: true } : p));
    expect(alertsDue({ now: new Date(at), ...db, properties: testKitchens, vendors }, new Set()).some((a) => a.kind === "driver_run")).toBe(false);
  });
});

describe("phone numbers", () => {
  it("reads BVI numbers the way people type them", () => {
    expect(normalizePhone("340 1234")).toBe("+12843401234");
    expect(normalizePhone("(284) 340-1234")).toBe("+12843401234");
    expect(normalizePhone("+1 284 340 1234")).toBe("+12843401234");
    expect(normalizePhone("+44 7700 900123")).toBe("+447700900123");
    expect(normalizePhone("12")).toBeNull();
  });
});

describe("weekly price-list reminders (founder, 15/12)", () => {
  const fish = { id: "mr-fish", name: "Sea World (Mr Fish)", short: "MF", dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5], minimumOrder: 0, phone: "+12845429196", bankName: "", accountMasked: "", priceListDay: 1 } as Vendor;
  const due = (at: string, sent = new Set<string>()) => alertsDue({ now: new Date(at), orders: [], vendorOrders: [], problems: [], payRuns: [], properties: [], vendors: [fish] }, sent).filter((a) => a.kind === "price_list");

  it("on the vendor's day from 8 am: the vendor and the order desk, once", () => {
    expect(due("2026-12-21T11:30:00Z")).toEqual([]); // Monday 7:30 am Tortola
    const out = due("2026-12-21T12:05:00Z"); // Monday 8:05 am
    expect(out.map((a) => a.to.kind)).toEqual(["vendor", "team"]);
    expect(out[0].text).toContain("this week's price list for Sea World (Mr Fish)");
    expect(due("2026-12-21T15:00:00Z", new Set(out.flatMap((a) => a.keys)))).toEqual([]);
  });

  it("not on other days, and not for vendors without a weekly list", () => {
    expect(due("2026-12-22T12:05:00Z")).toEqual([]); // Tuesday
    expect(alertsDue({ now: new Date("2026-12-21T12:05:00Z"), orders: [], vendorOrders: [], problems: [], payRuns: [], properties: [], vendors: [{ ...fish, priceListDay: undefined }] }, new Set()).filter((a) => a.kind === "price_list")).toEqual([]);
  });
});

describe("the kitchen follows its order (founder 29/12)", () => {
  it("placed → each vendor confirming as ordered → all confirmed; once each", async () => {
    const placed = (await due("2026-11-30T13:05:00Z")).find((a) => a.kind === "order_placed")!;
    expect(placed.to).toEqual({ kind: "property", propertyId: "saba-rock", roles: ["chef", "bartender", "purchasing", "owner"] });
    expect(placed.text).toContain(`Chef Marco placed ${orderId}`);
    expect(placed.text).toContain("Vendors confirm by 1 pm");
    const vo = (await localStore.load()).vendorOrders.find((v) => v.id === voId)!;
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    await mockRepo.confirmVendorOrder(vo.vendorId, vo.id, { ...draftConfirmation(vo), boxesPacked: 1, heavyBoxesPacked: 0 }, { who: "Rita" });
    const conf = (await due("2026-11-30T15:05:00Z")).filter((a) => a.kind === "order_confirmed");
    expect(conf.length).toBe(1);
    expect(conf[0].text).toMatch(/RiteWay confirmed .* as ordered\. (It's confirmed|All \d vendors have confirmed|\d of \d vendors confirmed so far): https/);
    expect((await due("2026-11-30T15:10:00Z")).filter((a) => a.kind === "order_confirmed")).toEqual([]);
  });

  it("a vendor still not confirmed at 1:05 pm: the kitchen and the order desk are told, once", async () => {
    await due("2026-11-30T13:05:00Z");
    const late = (await due("2026-11-30T17:05:00Z")).filter((a) => a.kind === "vendor_late"); // Mon 1:05 pm, for Tuesday
    expect(late.map((a) => a.to.kind).sort()).toEqual(["property", "team"]);
    expect(late.find((a) => a.to.kind === "property")!.text).toContain("hasn't confirmed");
    expect((await due("2026-11-30T17:10:00Z")).filter((a) => a.kind === "vendor_late")).toEqual([]);
  });
});

describe("order desk, vendor answers and the drop (founder 29/12)", () => {
  it("the order desk hears of every new order from a client", async () => {
    const d = (await due("2026-11-30T13:05:00Z")).find((a) => a.kind === "desk_new_order")!;
    expect(d.to).toEqual({ kind: "team" });
    expect(d.text).toMatch(new RegExp(`new order ${orderId} from Saba Rock \\(Chef Marco\\) for Tuesday 01/12: RiteWay \\$`));
  });

  it("the vendor gets the kitchen's answers to its changes, once, in plain words", async () => {
    await due("2026-11-30T13:05:00Z");
    const vo = (await localStore.load()).vendorOrders.find((v) => v.id === voId)!;
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    const input = draftConfirmation(vo);
    input.lines[vo.lines[0].id] = { qtyConfirmed: 1, change: { kind: "short", reason: "Only 1" } };
    input.lines[vo.lines[1].id] = { qtyConfirmed: vo.lines[1].qtyOrdered, change: { kind: "price", newPrice: 99, reason: "Market" } };
    await mockRepo.confirmVendorOrder(vo.vendorId, vo.id, { ...input, boxesPacked: 1, heavyBoxesPacked: 0 }, { who: "Rita" });
    expect(kinds(await due("2026-11-30T15:05:00Z"))).toContain("changes");
    vi.setSystemTime(new Date("2026-11-30T16:00:00Z"));
    await mockRepo.answerChange("saba-rock", vo.id, { lineId: vo.lines[0].id, choice: "fine" }, { who: "Chef Marco" });
    expect(kinds(await due("2026-11-30T16:05:00Z"))).not.toContain("answers"); // one still to answer
    await mockRepo.answerChange("saba-rock", vo.id, { lineId: vo.lines[1].id, choice: "dont_send" }, { who: "Chef Marco" });
    const [a, ...more] = (await due("2026-11-30T16:10:00Z")).filter((x) => x.kind === "answers");
    expect(more).toEqual([]);
    expect(a.to).toEqual({ kind: "vendor", vendorId: "riteway", roles: ["vendor_admin", "vendor_staff"] });
    expect(a.text).toContain("Saba Rock answered your changes");
    expect(a.text).toContain("send what you have (1");
    expect(a.text).toContain("don't send it");
    expect((await due("2026-11-30T16:15:00Z")).filter((x) => x.kind === "answers")).toEqual([]);
  });

  it("delivery morning: drop reminder at 8:30, then 'not dropped' at 10:05 to the vendor and the order desk", async () => {
    await due("2026-11-30T13:05:00Z");
    const vo = (await localStore.load()).vendorOrders.find((v) => v.id === voId)!;
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    await mockRepo.confirmVendorOrder(vo.vendorId, vo.id, { ...draftConfirmation(vo), boxesPacked: null, heavyBoxesPacked: null }, { who: "Rita" });
    await due("2026-11-30T15:05:00Z");
    expect(kinds(await due("2026-12-01T12:00:00Z"))).not.toContain("drop_reminder"); // 8:00, too early
    const r = (await due("2026-12-01T12:31:00Z")).find((x) => x.kind === "drop_reminder")!;
    expect(r.text).toContain("drop 1 PO at Speedy's Road Town by 10 am for the 10:40 am");
    expect(r.text).toContain("count the boxes as you hand them over");
    const late = (await due("2026-12-01T14:05:00Z")).filter((x) => x.kind === "not_dropped");
    expect(late.map((x) => x.to.kind).sort()).toEqual(["team", "vendor"]);
    expect((await due("2026-12-01T14:10:00Z")).filter((x) => x.kind === "not_dropped")).toEqual([]);
  });
});

describe("QA 29/12 follow-ups", () => {
  it("the kitchen says no to everything: the vendor hears 'don't send this PO'", async () => {
    await due("2026-11-30T13:05:00Z");
    const vo = (await localStore.load()).vendorOrders.find((v) => v.id === voId)!;
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    const input = draftConfirmation(vo);
    for (const l of vo.lines) input.lines[l.id] = { qtyConfirmed: l.qtyOrdered, change: { kind: "price", newPrice: l.price * 2, reason: "Market" } };
    await mockRepo.confirmVendorOrder(vo.vendorId, vo.id, { ...input, boxesPacked: 1, heavyBoxesPacked: 0 }, { who: "Rita" });
    await due("2026-11-30T15:05:00Z");
    vi.setSystemTime(new Date("2026-11-30T16:00:00Z"));
    for (const l of vo.lines) await mockRepo.answerChange("saba-rock", vo.id, { lineId: l.id, choice: "dont_send" }, { who: "Chef Marco" });
    expect((await localStore.load()).vendorOrders.find((v) => v.id === voId)!.status).toBe("removed");
    const a = (await due("2026-11-30T16:05:00Z")).find((x) => x.kind === "answers")!;
    expect(a.text).toContain("Nothing left to send: don't send this PO");
  });
});
