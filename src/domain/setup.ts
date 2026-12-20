// Setting up hotels/restaurants and vendors (admin screen "Kitchens and vendors"): the checks, in one place.
import { normalizePhone } from "./alerts";
import { paySettings } from "./settings";
import { checkPoSetup, DEFAULT_PO } from "./po";
import type { Area, DeliveryPoint, DropPoint, PoSetup, Property, Vendor, Weekday } from "./types";

export type PlaceStatus = "pending" | "active" | "paused";

/** Why a kitchen can't send orders right now (null = it can). Deliveries in progress and pay day carry on either way. */
export const holdText = (p: Pick<Property, "name" | "hold">) =>
  p.hold === "paused"
    ? `${p.name} is paused for new orders. Contact MarketBVI to order again.`
    : p.hold === "pending"
      ? `${p.name} is still being set up. MarketBVI will tell you when you can order.`
      : "";

export interface PropertySetup {
  id?: string;
  name: string;
  kind: Property["kind"];
  area: Area;
  deliveryPoint: DeliveryPoint;
  bargeDays: Weekday[];
  payDayOfMonth: number;
  approver: string;
  backupApprover: string;
  bank: string;
  phone: string;
  status: PlaceStatus;
  /** Purchase-order numbering (Purchase orders section). Absent = MarketBVI numbers. */
  po?: PoSetup;
}

export interface VendorSetup {
  id?: string;
  name: string;
  short: string;
  dropPoints: DropPoint[];
  deliveryDays: Weekday[];
  minimumOrder: number;
  phone: string;
  bankName: string;
  accountLast4: string;
  /** Takes additions after the 10 am cutoff, until 2 pm, on the same delivery. */
  lateOrders: boolean;
  closedOnHolidays: boolean;
  orderEmail: string;
  /** Vendors that deliver on Virgin Gorda themselves: when they arrive ("13:30"), "" = the usual time. */
  ownDeliveryEta: string;
  /** Copied on every order, comma-separated in the form. */
  orderCc: string[];
  /** Their customer number for each kitchen (propertyId → number). */
  customerNumbers?: Record<string, string>;
  /** Weekly price list due on this day (1 = Monday … 6 = Saturday); null = prices don't change weekly. */
  priceListDay?: Weekday | null;
  /** Two sign-offs for every confirmation: one person confirms, a different person approves. */
  twoPersonConfirm?: boolean;
}

/** What a vendor needs before orders can flow through consolidation, pay day and the order desk.
 *  The QR code only lets the vendor's people in: everything else is set up here first. */
export function vendorChecklist(v: VendorSetup, c: { products: number; office: number }) {
  const items = [
    { ok: v.deliveryDays.length > 0 && v.dropPoints.length > 0, label: "Delivery days, drop point and minimum", fix: "Fill them in below" },
    { ok: !!v.phone.trim(), label: "Phone for the order desk and kitchens", fix: "Add their phone below" },
    ...(paySettings.bankDetailsRequired ? [{ ok: !!v.bankName.trim() && /^\d{4}$/.test(v.accountLast4), label: "Bank for pay day", fix: "Add bank and last 4 below" }] : []),
    { ok: c.products > 0, label: c.products ? `Price list: ${c.products} product${c.products === 1 ? "" : "s"}` : "Price list", fix: "Import their price list" },
    { ok: c.office > 0, label: c.office ? `Office in the app: ${c.office} ${c.office === 1 ? "person" : "people"}` : "Someone in the app to confirm orders", fix: "Invite their office with a QR. Until then the order desk confirms by phone" },
  ];
  return { items, ready: items.every((i) => i.ok), missing: items.filter((i) => !i.ok).length };
}

/** "Saba Rock" → "saba-rock" (ids never change once made). */
export const idFor = (name: string) =>
  name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const days = (xs: number[]) => [...new Set(xs)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() as Weekday[];

/** Cleans a property's setup; throws the first problem in plain words. */
export function checkProperty(p: PropertySetup): PropertySetup {
  const name = p.name.trim();
  if (name.length < 2) throw new Error("Give the hotel or restaurant a name");
  if (!["hotel", "restaurant", "beach_bar", "caterer"].includes(p.kind)) throw new Error("Pick what kind of place it is");
  if (!["north_sound", "valley"].includes(p.area)) throw new Error("Pick North Sound or the Valley");
  if (!["gun_creek", "spanish_town_collect"].includes(p.deliveryPoint)) throw new Error("Pick how Speedy's boxes reach them");
  if (p.area === "valley" && p.deliveryPoint === "gun_creek") throw new Error("A Valley kitchen collects at Spanish Town: our driver only hands over at Gun Creek for North Sound");
  if (p.area === "north_sound" && p.deliveryPoint === "spanish_town_collect") throw new Error("A North Sound kitchen is handed its boxes at Gun Creek, not Spanish Town");
  if (p.bargeDays.includes(0)) throw new Error("No barge deliveries on Sunday: pick Monday to Saturday");
  if (!Number.isInteger(p.payDayOfMonth) || p.payDayOfMonth < 1 || p.payDayOfMonth > 28) throw new Error("Pay day is a day of the month from 1 to 28");
  if (p.status === "active" && !p.approver.trim()) throw new Error("Add the approver before making it active: they approve pay day");
  if (paySettings.bankDetailsRequired && p.status === "active" && !p.bank.trim()) throw new Error("Add their bank before making it active: it sends the vendors their money on pay day");
  const phone = p.phone.trim() ? normalizePhone(p.phone) : "";
  if (phone === null) throw new Error("That phone number doesn't look right. Try 340 1234");
  return { ...p, id: p.id ?? idFor(name), name, bargeDays: days(p.bargeDays), approver: p.approver.trim(), backupApprover: p.backupApprover.trim(), bank: p.bank.trim(), phone, po: checkPoSetup(p.po) };
}

/** Cleans a vendor's setup; throws the first problem in plain words. Never a full account number (CLAUDE.md). */
export function checkVendor(v: VendorSetup): VendorSetup {
  const name = v.name.trim();
  if (name.length < 2) throw new Error("Give the vendor a name");
  const short = v.short.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,4}$/.test(short)) throw new Error("The short code is 2–4 letters or numbers, used in order numbers (MB-3001-RW)");
  const dropPoints = [...new Set(v.dropPoints)].filter((d) => d === "speedys_road_town" || d === "trellis_bay_barge" || d === "vendor_virgin_gorda");
  if (!dropPoints.length) throw new Error("Pick where they drop: Speedy's Road Town, the Trellis Bay barge, or they deliver on Virgin Gorda");
  const ownDeliveryEta = (v.ownDeliveryEta ?? "").trim();
  if (ownDeliveryEta && !/^([01]\d|2[0-3]):[0-5]\d$/.test(ownDeliveryEta)) throw new Error("Their arrival time is a time like 13:30");
  const deliveryDays = days(v.deliveryDays);
  if (!deliveryDays.length) throw new Error("Pick at least one delivery day");
  if (deliveryDays.includes(0)) throw new Error("No deliveries on Sunday: pick Monday to Saturday");
  if (!(v.minimumOrder >= 0) || v.minimumOrder > 100000) throw new Error("The minimum order is an amount in dollars (0 for none)");
  if (paySettings.bankDetailsRequired || v.accountLast4.trim()) {
    if (!/^\d{4}$/.test(v.accountLast4)) throw new Error("Add the last 4 digits of their bank account (never the full number): pay day can't pay them without it");
  }
  if (paySettings.bankDetailsRequired && !v.bankName.trim()) throw new Error("Add their bank: pay day can't pay them without it");
  if (!v.phone.trim()) throw new Error("Add their phone: the order desk and kitchens call it");
  const phone = normalizePhone(v.phone);
  if (phone === null) throw new Error("That phone number doesn't look right. Try 340 1234");
  const rule = checkOrderRule(v);
  const priceListDay = v.priceListDay ?? null;
  if (priceListDay !== null && !(Number.isInteger(priceListDay) && priceListDay >= 1 && priceListDay <= 6)) throw new Error("The price list day is Monday to Saturday");
  const customerNumbers = Object.fromEntries(Object.entries(v.customerNumbers ?? {}).map(([k, n]) => [k, n.trim()]).filter(([, n]) => n));
  if (Object.values(customerNumbers).some((n) => String(n).length > 30)) throw new Error("A customer number is 30 characters at most");
  return { ...v, ...rule, twoPersonConfirm: !!v.twoPersonConfirm, ownDeliveryEta, priceListDay, customerNumbers, id: v.id ?? idFor(name), name, short, dropPoints, deliveryDays, minimumOrder: Math.round(v.minimumOrder * 100) / 100, phone, bankName: v.bankName.trim() };
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Late additions, holidays and order email; throws the first problem in plain words. */
export function checkOrderRule(v: Pick<VendorSetup, "lateOrders" | "closedOnHolidays" | "orderEmail" | "orderCc">) {
  const orderEmail = (v.orderEmail ?? "").trim().toLowerCase();
  if (orderEmail && !EMAIL.test(orderEmail)) throw new Error("Their order email doesn't look right");
  // One email per box, or several pasted into one (commas, semicolons, spaces or new lines between them).
  const orderCc = [...new Set((v.orderCc ?? []).flatMap((e) => e.split(/[\s,;]+/)).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const bad = orderCc.find((e) => !EMAIL.test(e));
  if (bad) throw new Error(`${bad} doesn't look like an email`);
  return { lateOrders: !!v.lateOrders, closedOnHolidays: !!v.closedOnHolidays, orderEmail, orderCc: orderCc.filter((e) => e !== orderEmail) };
}

export const fromProperty = (p: Property, status: PlaceStatus): PropertySetup => ({
  id: p.id, name: p.name, kind: p.kind, area: p.area, deliveryPoint: p.deliveryPoint, bargeDays: p.bargeDays, payDayOfMonth: p.payDayOfMonth,
  approver: p.approver, backupApprover: p.backupApprover, bank: p.bank, phone: p.phone ?? "", status, po: p.po ?? DEFAULT_PO,
});
export const fromVendor = (v: Vendor): VendorSetup => ({
  id: v.id, name: v.name, short: v.short, dropPoints: v.dropPoints, deliveryDays: v.deliveryDays, minimumOrder: v.minimumOrder, phone: v.phone, bankName: v.bankName,
  accountLast4: v.accountMasked.replace(/\D/g, "").slice(-4),
  lateOrders: !!v.lateOrders,
  closedOnHolidays: !!v.closedOnHolidays, orderEmail: v.orderEmail ?? "", orderCc: v.orderCc ?? [], ownDeliveryEta: v.ownDeliveryEta ?? "",
  priceListDay: v.priceListDay ?? null,
  customerNumbers: v.customerNumbers ?? {},
  twoPersonConfirm: !!v.twoPersonConfirm,
});
