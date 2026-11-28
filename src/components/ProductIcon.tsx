import type { Category } from "@/domain/types";

// Placeholder icons until the drawn product icons from design B arrive.
const glyph: Record<Category, string> = {
  produce: "🥬",
  meat: "🥩",
  seafood: "🐟",
  dairy: "🧀",
  dry: "🌾",
  bakery: "🥐",
  beverage: "🥤",
  wine_spirits: "🍷",
  frozen: "🧊",
};

export function ProductIcon({ category, size = 44 }: { category: Category; size?: number }) {
  return (
    <div
      className="grid shrink-0 place-items-center rounded-xl bg-sand/70"
      style={{ width: size, height: size, fontSize: size * 0.5 }}
      aria-hidden
    >
      {glyph[category]}
    </div>
  );
}
