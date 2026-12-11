import { friendlyTime } from "@/domain/dates";
// Plain-English words for where an order is (UI text only; the rules live in src/domain).
import { pendingCount } from "@/domain/answers";
import { readyToCheckIn } from "@/domain/delivery";
import type { Order, OrderStatus, VendorOrder } from "@/domain/types";
import { mapLeg } from "./IslandMap";

export const SIMPLE_STEPS = ["Ordered", "Confirmed", "On the way", "Arrived", "Checked in"] as const;

export function stepIndex(status: OrderStatus): number {
  return { ordered: 0, confirmed: 1, on_the_way: 2, arrived: 3, checked_in: 4, closed: 4 }[status];
}

const live = (vos: VendorOrder[]) => vos.filter((v) => v.status !== "removed");

/** Where the furthest-behind shipment is, in words. */
export function legWords(vo: VendorOrder): string {
  const l = mapLeg(vo);
  const barge = l.route === "barge";
  switch (l.at) {
    case null:
    case "packed":
      return vo.status === "sent" ? "Sent to the vendor" : l.route === "vendor_delivers" ? "Being packed on Virgin Gorda" : "Being packed in Road Town";
    case "dropped":
      return l.route === "vendor_delivers" ? `Delivered by the vendor at ${vo.shipment.arrivesAt === "Gun Creek" ? "Gun Creek" : "your door"}` : barge ? "Dropped at Trellis Bay" : "Dropped at Speedy's, Road Town";
    case "departed":
      return barge ? "On the barge" : l.route === "speedys_gun_creek" ? "On the ferry to Spanish Town" : "On the ferry. Collect it at Speedy's, Spanish Town";
    case "collected":
      return "With our driver to Gun Creek";
    case "handed_over":
      return "Handed to your boat at Gun Creek";
    case "checked_in":
      return "Checked in";
  }
}

const rank = ["sent", "confirmed", "confirmed_with_changes", "dropped", "in_transit", "handed_over", "checked_in"];

export function headline(order: Order, vendorOrders: VendorOrder[]): string {
  const vos = live(vendorOrders);
  const changes = vos.reduce((n, v) => n + pendingCount(v), 0);
  if (changes) return `${changes} change${changes === 1 ? "" : "s"} to review`;
  if (order.status === "closed") return "Paid";
  if (order.status === "checked_in") return "Checked in";
  if (vos.length && vos.some(readyToCheckIn)) return vos.every((v) => readyToCheckIn(v) || v.status === "checked_in") ? "Everything's here. Check it in." : "Part of it is here. Check it in.";
  const waiting = vos.filter((v) => v.status === "sent").length;
  if (waiting) return `Waiting for ${waiting} vendor${waiting === 1 ? "" : "s"} to confirm`;
  const behind = [...vos].sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status))[0];
  return behind ? legWords(behind) : "Sent to vendors";
}

/** Tone for the status tag. */
export function headlineTone(order: Order, vendorOrders: VendorOrder[]): "grey" | "palm" | "mango" | "coral" {
  const vos = live(vendorOrders);
  if (vos.some((v) => pendingCount(v) > 0)) return "mango";
  if (order.status === "checked_in" || order.status === "closed") return "palm";
  if (vos.some(readyToCheckIn)) return "mango";
  // Waiting on someone (vendors to confirm) or moving: mango. Grey only when there's nothing left to happen.
  return "mango";
}

export function placeWords(vendorOrders: VendorOrder[]): string {
  const routes = new Set(live(vendorOrders).map((v) => v.shipment.route));
  if (routes.has("speedys_gun_creek") && routes.has("barge")) return "by ferry and barge";
  if (routes.has("speedys_gun_creek")) return `at Gun Creek, around ${friendlyTime(live(vendorOrders).find((v) => v.shipment.route === "speedys_gun_creek")?.shipment.eta ?? "11:45")}`;
  if (routes.has("speedys_spanish_town")) return "at Speedy's, Spanish Town";
  if (routes.has("vendor_delivers")) return `from the vendor on Virgin Gorda, around ${friendlyTime(live(vendorOrders).find((v) => v.shipment.route === "vendor_delivers")?.shipment.eta ?? "13:30")}`;
  return "at your dock by barge";
}

export const vendorList = (names: string[]) => (names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
