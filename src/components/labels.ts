import { feeSettings } from "@/domain/settings";
import { usd } from "@/domain/money";
import type { Category } from "@/domain/types";

export const categoryLabel: Record<Category, string> = {
  produce: "Produce",
  meat: "Meat",
  seafood: "Seafood",
  dairy: "Dairy & eggs",
  dry: "Dry goods",
  bakery: "Bakery",
  beverage: "Beverages",
  wine_spirits: "Wine & spirits",
  frozen: "Frozen",
  supplies: "Supplies",
};

/** Shown on the "i" next to Service charge (founder, 8/12: the rate isn't in the label). From the fee settings. */
export function serviceInfo(extra?: string): string {
  const f = feeSettings;
  const large = f.serviceRateLarge !== f.serviceRate ? ` (${Math.round(f.serviceRateLarge * 100)}% on orders over ${usd(f.largeOrderThreshold).replace(".00", "")})` : "";
  const base = `MarketBVI's service charge: ${Math.round(f.serviceRate * 100)}% of the goods${large}, at least ${usd(f.serviceMinimum).replace(".00", "")} per delivery day. Vendors pay no commission.`;
  return extra ? `${base} ${extra}` : base;
}
