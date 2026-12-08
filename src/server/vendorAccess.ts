// Who may change a vendor's products (founder, 8/12): its office everything, its packing staff stock only,
// MarketBVI's order desk and admins everything (to help a vendor). Anyone else: nothing.
import type { Ctx } from "./permissions";

export type ProductAccess = "office" | "stock" | null;

export function productAccess(ctx: Pick<Ctx, "memberships">, vendorId: string): ProductAccess {
  if (!vendorId) return null;
  if (ctx.memberships.some((m) => m.role === "admin" || m.role === "order_desk")) return "office";
  if (ctx.memberships.some((m) => m.role === "vendor_admin" && m.vendorId === vendorId)) return "office";
  if (ctx.memberships.some((m) => m.role === "vendor_staff" && m.vendorId === vendorId)) return "stock";
  return null;
}
