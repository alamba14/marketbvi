// Small wording helpers used across screens.
/** "Gourmet Foods’ minimum", "RiteWay’s minimum". */
export const possessive = (name: string) => (name.endsWith("s") ? `${name}’` : `${name}’s`);

const IRREGULAR: Record<string, string> = { box: "boxes", each: "each", lb: "lb", oz: "oz", kg: "kg", g: "g", ml: "ml", l: "l", dozen: "dozen" };
/** "1 case", "2 cases", "3 lb", "2 boxes". */
export function qtyUnit(qty: number, unit: string): string {
  if (qty === 1 || !unit) return `${qty} ${unit}`.trim();
  const u = unit.toLowerCase();
  const plural = IRREGULAR[u] ?? (/(s|x|ch|sh)$/.test(u) ? `${unit}es` : /[^aeiou]y$/.test(u) ? `${unit.slice(0, -1)}ies` : `${unit}s`);
  return `${qty} ${plural}`;
}
