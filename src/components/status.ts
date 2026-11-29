import type { OrderStatus, VendorOrderStatus } from "@/domain/types";

export const vendorStatusLabel: Record<VendorOrderStatus, { buyer: string; vendor: string; tone: "grey" | "palm" | "mango" | "coral" }> = {
  sent: { buyer: "Waiting for vendor", vendor: "To pack and confirm", tone: "mango" },
  confirmed: { buyer: "Confirmed", vendor: "Confirmed", tone: "palm" },
  confirmed_with_changes: { buyer: "Confirmed with changes", vendor: "Confirmed with changes", tone: "mango" },
  dropped: { buyer: "Dropped off", vendor: "Dropped off", tone: "palm" },
  in_transit: { buyer: "On the way", vendor: "On the way", tone: "palm" },
  handed_over: { buyer: "Arrived", vendor: "Delivered", tone: "palm" },
  checked_in: { buyer: "Checked in", vendor: "Checked in", tone: "palm" },
  removed: { buyer: "Removed", vendor: "Removed by the kitchen", tone: "grey" },
};

export const orderSteps: { key: OrderStatus; label: string }[] = [
  { key: "ordered", label: "Ordered" },
  { key: "confirmed", label: "Confirmed" },
  { key: "on_the_way", label: "On the way" },
  { key: "arrived", label: "Arrived" },
  { key: "checked_in", label: "Checked in" },
];
