"use client";
// The walkthrough on the REAL screens (founder, 5/12): each step of "How an order moves" opens the screen where
// that step is done, filled with example data. While it runs, this browser switches to the demo store (kept in
// this browser only — see activeSource in src/lib/supabase.ts), so nothing touches the live database. The
// person's own sign-in and carts are put aside and given back when they leave the walkthrough.
//
// Each step builds its example world fresh, with the service's own commands, as if it had happened at the
// right times (a short-lived clock for the setup only), so every button on the screen works for real.
import { draftConfirmation } from "@/domain/confirm";
import { addDays, orderDay, todayISO, tortolaInstant, weekdayOf } from "@/domain/dates";
import { autoAcceptInput } from "@/domain/delivery";
import { earliestDeliveryDate } from "@/domain/planner";
import { payDateFor } from "@/domain/settle";
import { TOUR_STEPS } from "@/domain/tour";
import type { Cart, Role, Session, VendorOrder } from "@/domain/types";
import { TOUR_KEY } from "@/lib/supabase";
import { tourState, type TourState } from "@/state/tour";
export { exitTour, tourState, type TourState } from "@/state/tour";
import { mockRepo } from "@/data/mock/mockRepo";
import { useCart, useSession } from "@/state/stores";

const P = "saba-rock";
const desk = { who: "Order desk, Kay" };
const driverActor = { who: "Driver, Leroy" };
const LINES = [
  { productId: "rw-limes", qty: 2 },
  { productId: "rw-eggs", qty: 1 },
  { productId: "rw-mahi", qty: 3 },
  { productId: "fd-croissant", qty: 4 },
  { productId: "fd-brie", qty: 2 },
];
/** A small drawing standing in for the receiver's photo of a crushed case. */
const PHOTO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#EFE5CC"/><path d="M30 40 L120 30 L135 90 L40 100 Z" fill="#c9a66b" stroke="#7a5a2b" stroke-width="3"/><path d="M60 38 L75 70 L58 98" stroke="#7a5a2b" stroke-width="3" fill="none"/><circle cx="100" cy="60" r="9" fill="#7fae3a"/><circle cx="112" cy="72" r="8" fill="#7fae3a"/><text x="80" y="115" font-size="10" text-anchor="middle" fill="#12343B">example photo</text></svg>`,
  );

/** Run the setup as if it were `iso` (never later than now), then put the real clock back. */
async function at<T>(iso: Date, fn: () => Promise<T>): Promise<T> {
  const Real = Date;
  const offset = Math.min(iso.getTime(), Real.now() - 60_000) - Real.now();
  class Then extends Real {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(Real.now() + offset);
      else super(...(args as [number]));
    }
    static now() {
      return Real.now() + offset;
    }
  }
  globalThis.Date = Then as DateConstructor;
  try {
    return await fn();
  } finally {
    globalThis.Date = Real;
  }
}

async function place(day: string) {
  return mockRepo.placeOrder({ propertyId: P, deliveryDate: day, lines: LINES, notes: {} }, "Chef Marco");
}
const byVendor = (vos: VendorOrder[], id: string) => vos.find((v) => v.vendorId === id)!;
const fresh = async (vo: VendorOrder) => (await mockRepo.getVendorOrder(vo.vendorId, vo.id))!;

/** Confirm both vendors: RiteWay raises the limes and weighs the mahi; the French Deli weighs the brie. */
async function confirmAll(vos: VendorOrder[]) {
  const rw = byVendor(vos, "riteway");
  const fd = byVendor(vos, "french-deli");
  const a = draftConfirmation(rw);
  const limes = rw.lines.find((l) => l.productId === "rw-limes")!;
  const mahi = rw.lines.find((l) => l.productId === "rw-mahi")!;
  a.lines[limes.id] = { qtyConfirmed: limes.qtyOrdered, change: { kind: "price", newPrice: 61, reason: "New season price from the farm" } };
  a.lines[mahi.id] = { qtyConfirmed: 3.4, change: null };
  await mockRepo.confirmVendorOrder("riteway", rw.id, a, { who: "RiteWay office" });
  const b = draftConfirmation(fd);
  const brie = fd.lines.find((l) => l.productId === "fd-brie")!;
  b.lines[brie.id] = { qtyConfirmed: 2.1, change: null };
  await mockRepo.confirmVendorOrder("french-deli", fd.id, b, { who: "French Deli" });
  return { rw: await fresh(rw), fd: await fresh(fd) };
}

async function answerAll(rw: VendorOrder) {
  for (const l of rw.lines.filter((x) => x.change && !x.answer))
    await mockRepo.answerChange(P, rw.id, { lineId: l.id, choice: "accept" }, { who: "Chef Marco" });
}

async function stage(vos: VendorOrder[], s: "dropped" | "departed" | "collected" | "handed_over") {
  for (const v of vos) {
    const cur = await fresh(v);
    const actor = s === "dropped" ? { who: v.vendorId === "riteway" ? "RiteWay office" : "French Deli" } : s === "departed" ? desk : driverActor;
    await mockRepo.recordCheckpoints([{ vendorOrderId: v.id, stage: s, count: cur.boxesPacked ?? 1, receiver: s === "handed_over" ? "Capt. Joe" : s === "dropped" ? "Maria" : undefined }], actor, s === "dropped" ? { vendorId: v.vendorId } : undefined);
  }
}

/** Today's delivery day for the steps that happen "today" (Sunday has none: Monday). */
const deliveryToday = () => (weekdayOf(todayISO()) === 0 ? addDays(todayISO(), 1) : todayISO());

/** An order for `day`, placed the day before and taken up to `upTo`. */
async function world(day: string, upTo: "placed" | "confirmed" | "answered" | "dropped" | "departed" | "handed_over" | "checked_in" | "credit") {
  const eve = orderDay(day);
  // Placed a few days ahead, before its 10 am cutoff, whatever day it is (Saturday's and Monday's orders close on Friday).
  const { order, vendorOrders } = await at(tortolaInstant(addDays(day, -4), "09:00"), () => place(day));
  if (upTo === "placed") return { order, rw: byVendor(vendorOrders, "riteway"), fd: byVendor(vendorOrders, "french-deli") };
  let { rw, fd } = await at(tortolaInstant(eve, "12:00"), () => confirmAll(vendorOrders));
  if (upTo !== "confirmed") await at(tortolaInstant(eve, "14:00"), () => answerAll(rw));
  const steps = ["dropped", "departed", "collected", "handed_over"] as const;
  const times = { dropped: "09:30", departed: "10:40", collected: "11:20", handed_over: "11:50" };
  const goTo = upTo === "credit" || upTo === "checked_in" ? 4 : Math.max(0, steps.indexOf(upTo as (typeof steps)[number]) + 1);
  for (const s of steps.slice(0, goTo)) await at(tortolaInstant(day, times[s]), () => stage([rw, fd], s));
  if (upTo === "checked_in" || upTo === "credit") {
    await at(tortolaInstant(day, "12:30"), async () => {
      for (const v of [rw, fd]) {
        const cur = await fresh(v);
        const input = { ...autoAcceptInput(cur), signedBy: "Ravi", tempF: 38 };
        if (upTo === "credit" && v.vendorId === "riteway") {
          const limes = cur.lines.find((l) => l.productId === "rw-limes")!;
          input.lines = input.lines.map((x) => (x.lineId === limes.id ? { lineId: limes.id, result: "problem" as const, reason: "damaged" as const, qty: 1, photo: PHOTO, note: "Case crushed in the box" } : x));
        }
        await mockRepo.checkIn(P, v.id, input, { who: "Ravi" });
      }
    });
  }
  rw = await fresh(rw);
  fd = await fresh(fd);
  return { order, rw, fd };
}

const SESSIONS = {
  chef: { kind: "buyer", propertyId: P, userName: "Chef Marco", roles: ["chef"] },
  receiver: { kind: "buyer", propertyId: P, userName: "Receiving, Ravi", roles: ["receiver"] },
  accounts: { kind: "buyer", propertyId: P, userName: "Accounts, Kim", roles: ["accounts"] },
  vendor: { kind: "vendor", vendorId: "riteway", userName: "RiteWay office", roles: ["vendor_admin"] },
  desk: { kind: "team", userName: "Order desk, Kay", roles: ["order_desk"] },
  driver: { kind: "driver", userName: "Driver, Leroy", roles: ["driver"] },
} satisfies Record<string, Session>;

/** Build step `i`'s example world; returns whose screen to show and where. Packing staff see their own
 *  (no prices, no payments) vendor screens. */
async function prepare(i: number, role: Role): Promise<{ session: Session; path: string }> {
  const sessions = { ...SESSIONS, vendor: { ...SESSIONS.vendor, roles: [role === "vendor_staff" ? "vendor_staff" : "vendor_admin"] as Role[] } };
  const id = TOUR_STEPS[i].id;
  await mockRepo.resetDemo();
  const next = earliestDeliveryDate(new Date());
  switch (id) {
    case "order": {
      useCart.setState((s) => ({ carts: { ...s.carts, [P]: { propertyId: P, deliveryDate: next, lines: LINES, notes: {} } as Cart } }));
      return { session: sessions.chef, path: "/buyer/cart" };
    }
    case "vendor-new": {
      await world(next, "placed");
      return { session: sessions.vendor, path: "/vendor" };
    }
    case "confirm": {
      const { rw } = await world(next, "placed");
      return { session: sessions.vendor, path: `/vendor/orders/${rw.id}` };
    }
    case "answer": {
      const { order } = await world(next, "confirmed");
      return { session: sessions.chef, path: `/buyer/orders/${order.id}` };
    }
    case "drop": {
      await world(deliveryToday(), "answered");
      return { session: sessions.vendor, path: "/vendor" };
    }
    case "ferry": {
      await world(deliveryToday(), "dropped");
      return { session: sessions.desk, path: "/team/day" };
    }
    case "handover": {
      await world(deliveryToday(), "departed");
      return { session: sessions.driver, path: "/driver" };
    }
    case "checkin": {
      const { order, rw } = await world(deliveryToday(), "handed_over");
      return { session: sessions.receiver, path: `/buyer/orders/${order.id}/check-in/${rw.id}` };
    }
    case "credit": {
      const { rw } = await world(deliveryToday(), "credit");
      return { session: sessions.vendor, path: `/vendor/orders/${rw.id}` };
    }
    case "payday": {
      // A delivery last month (two months back early in the month, before its statement can be approved).
      const now = todayISO();
      const back = Number(now.slice(8, 10)) >= 5 ? 1 : 2;
      const d = new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1 - back, 10));
      let day = d.toISOString().slice(0, 10);
      if (weekdayOf(day) === 0) day = addDays(day, 1);
      await world(day, "checked_in");
      if (role !== "vendor_admin") return { session: sessions.accounts, path: "/buyer/pay" };
      // The vendor office's side: the kitchen has approved the month and paid; the vendor taps Received.
      // Approved and paid on the month's pay day, as it should be (not today, months late).
      const property = (await mockRepo.getProperty(P))!;
      await at(tortolaInstant(payDateFor(property, day.slice(0, 7)), "09:00"), async () => {
        const run = await mockRepo.approvePaymentRun(P, day.slice(0, 7), { who: "Accounts, Kim" });
        await mockRepo.markRunSent(P, run.id, { who: "Accounts, Kim" });
      });
      return { session: sessions.vendor, path: "/vendor/payments" };
    }
  }
  throw new Error(`No screen for step ${id}`);
}

/** Start the walkthrough (or move to another step) and open that step's screen — no reload, no sign-in:
 *  the example sign-in for that screen is set here, and the layouts don't send anyone to sign in while it runs. */
export async function goToStep(i: number, role: Role | undefined, open: (path: string) => void) {
  const was = tourState();
  const state: TourState = was
    ? { ...was, step: i, role: role ?? was.role, at: Date.now() }
    : { role: role ?? "chef", step: i, real: useSession.getState().session, carts: useCart.getState().carts, at: Date.now() };
  localStorage.setItem(TOUR_KEY, JSON.stringify(state)); // from here this browser uses example data
  const { session, path } = await prepare(i, state.role);
  useSession.getState().signIn(session);
  open(path);
}

/** Whose screen a step shows for this role (pay day: the vendor office sees its own Payments). */
export const screenOf = (id: string, role: Role) => (id === "payday" && role === "vendor_admin" ? "Vendor's screen" : SCREEN_OF[id]);

/** Whose screen each step shows. */
export const SCREEN_OF: Record<string, string> = {
  order: "Chef's screen",
  "vendor-new": "Vendor's screen",
  confirm: "Vendor's screen",
  answer: "Chef's screen",
  drop: "Vendor's screen",
  ferry: "Order desk's screen",
  handover: "Driver's screen",
  checkin: "Receiving's screen",
  credit: "Vendor's screen",
  payday: "Accounts' screen",
};
