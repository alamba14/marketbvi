"use client";
import type { Category } from "@/domain/types";

// Drawn product pictures from design B: [background, ink, svg body].
import { useState } from "react";

const PIC: Record<string, [string, string, string]> = {
  fish: ["#DCEBF2", "#2E6F8E", '<path d="M2.5 12c3-4.5 9-5.5 13-2.5l4.5-3.5v12l-4.5-3.5c-4 3-10 2-13-2.5z"/><circle cx="8" cy="11" r="1" fill="#fff"/>'],
  shrimp: ["#FBE3DA", "#C4512F", '<path d="M7 5.5a7.5 7.5 0 1 0 12.5 6h-4a3.6 3.6 0 1 1-5.4-3.1z"/><path d="M7 5.5 4 3.5M8.5 5 7 2.5" stroke="#C4512F" stroke-width="1.4" fill="none" stroke-linecap="round"/>'],
  scallop: ["#FBEBD9", "#C77A2E", '<path d="M12 4c5 0 8.5 4 8.5 8L12 20 3.5 12C3.5 8 7 4 12 4z"/><path d="M12 6v12M8.5 7l2.5 11M15.5 7 13 18" stroke="#FBEBD9" stroke-width="1.1"/>'],
  steak: ["#F7DEDC", "#A6362E", '<path d="M5 8.5c3-4.5 11-5 14-.5s.5 10.5-5.5 11S4 17.5 3.5 13.5c-.2-1.8.4-3.4 1.5-5z"/><circle cx="14.5" cy="11" r="2.3" fill="#F7DEDC"/>'],
  chicken: ["#FBEBD9", "#B9772F", '<path d="M14.5 3.5a6 6 0 0 1 1.8 11.2l-2.8 1-3.6 3.8a1.6 1.6 0 1 1-2.3-2.2l3.7-3.7.9-2.9a6 6 0 0 1 2.3-7.2z"/>'],
  lamb: ["#F7DEDC", "#A6362E", '<path d="M4 15c2-6 7-9 12-8l3-3 1.5 1.5-3 3c1 5-2 10-8 12-3 1-6-2-5.5-5.5z"/>'],
  ham: ["#F8E1DA", "#B4513F", '<path d="M6 4c6-1 12 4 12 10 0 3-2 5-5 5-6 0-10-6-9-11 .3-2 .8-3.6 2-4z"/><path d="M17 17.5l3 3" stroke="#B4513F" stroke-width="2.4" stroke-linecap="round"/>'],
  lime: ["#E3F1D9", "#4F8A2B", '<circle cx="12" cy="12" r="8"/><path d="M12 5v14M5 12h14M7 7l10 10M17 7 7 17" stroke="#E3F1D9" stroke-width="1"/>'],
  tomato: ["#FBE0DA", "#C9412E", '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 6.5 9 4.5M12 6.5l3-2M12 6.5V3.5" stroke="#3E7A2E" stroke-width="1.8" stroke-linecap="round"/>'],
  avocado: ["#E6F0D6", "#4E7A2C", '<path d="M12 3c3 0 5 4 6 8 1.3 5-1.6 9-6 9s-7.3-4-6-9c1-4 3-8 6-8z"/><circle cx="12" cy="14" r="3" fill="#B5793A"/>'],
  onion: ["#F6EAD3", "#B07A2E", '<path d="M12 3c1 3 7 5 7 10a7 7 0 0 1-14 0c0-5 6-7 7-10z"/><path d="M12 9v9M9.5 11c-.8 2-.8 5 0 7M14.5 11c.8 2 .8 5 0 7" stroke="#F6EAD3" stroke-width="1"/>'],
  lettuce: ["#E3F1D9", "#3E8A3A", '<path d="M12 3c4 0 8 3 8 8 0 4-3.5 9-8 9s-8-5-8-9c0-5 4-8 8-8z"/><path d="M12 6v13M12 10l-3.5-2.5M12 13l4-3M12 16l-4-2.5" stroke="#E3F1D9" stroke-width="1.2" stroke-linecap="round"/>'],
  eggs: ["#F6EEDD", "#C9A15A", '<ellipse cx="9" cy="13" rx="4.5" ry="6"/><ellipse cx="15.5" cy="12" rx="4.5" ry="6" fill="#E3C98C"/>'],
  butter: ["#FBF0C9", "#D3A21E", '<path d="M3 11l5-4h13v7l-5 4H3z"/><path d="M3 11h13l5-4M16 11v7" stroke="#FBF0C9" stroke-width="1.2" fill="none"/>'],
  cheese: ["#FBF0C9", "#D9A520", '<path d="M3 17V10l14-5 4 5v7z"/><circle cx="8" cy="13.5" r="1.4" fill="#FBF0C9"/><circle cx="14" cy="12" r="1" fill="#FBF0C9"/><circle cx="16" cy="15" r="1.3" fill="#FBF0C9"/>'],
  carton: ["#E4EEF3", "#4E7FA0", '<path d="M7 7l2-4h6l2 4v13H7z"/><path d="M7 7h10" stroke="#E4EEF3" stroke-width="1.2"/><rect x="9" y="11" width="6" height="5" rx="1" fill="#E4EEF3"/>'],
  wine: ["#F3DFE6", "#8E2C4E", '<path d="M10.5 2h3v5c2 1 2.5 2.5 2.5 4v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V11c0-1.5.5-3 2.5-4z"/><rect x="8" y="13" width="8" height="4" fill="#F3DFE6"/>'],
  rose: ["#FBE4E4", "#D2607A", '<path d="M10.5 2h3v5c2 1 2.5 2.5 2.5 4v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V11c0-1.5.5-3 2.5-4z"/><rect x="8" y="13" width="8" height="4" fill="#FBE4E4"/>'],
  bubbly: ["#F6EDD2", "#B08A2A", '<path d="M10.5 4h3v4c2 1 2.5 2.5 2.5 4v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9c0-1.5.5-3 2.5-4z"/><circle cx="17.5" cy="4" r="1.2"/><circle cx="19" cy="7" r=".9"/><circle cx="6.5" cy="5" r="1"/>'],
  spirit: ["#E9E4F2", "#5A4A8A", '<path d="M10 2.5h4v3h1.5a1.5 1.5 0 0 1 1.5 1.5v14a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7a1.5 1.5 0 0 1 1.5-1.5H10z"/><rect x="8.5" y="11" width="7" height="5" fill="#E9E4F2"/>'],
  beer: ["#FBEFD3", "#C98A16", '<rect x="7" y="4" width="10" height="17" rx="2"/><path d="M7 8h10M7 17h10" stroke="#FBEFD3" stroke-width="1.2"/>'],
  water: ["#DDEEF5", "#2F86B0", '<path d="M10 2h4v2.5l1.5 2V21a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V6.5l1.5-2z"/><path d="M8.5 11h7M8.5 15h7" stroke="#DDEEF5" stroke-width="1.2"/>'],
  bread: ["#F6E6CC", "#B47A35", '<path d="M4 17.5C2.5 16 6 9 11 6s9.5-3 10.5-1.5S18 12 13 15s-7.5 4-9 2.5z"/><path d="M8.5 12.5l1.5 1.5M11.5 10.2l1.5 1.5M14.6 8.2l1.4 1.4" stroke="#F6E6CC" stroke-width="1.4" stroke-linecap="round"/>'],
  croissant: ["#F6E6CC", "#C08636", '<path d="M3 15c0-5 4-9 9-9s9 4 9 9c-1.5-1-3-1.5-4-1l-2-3-3 2-3-2-2 3c-1-.5-2.5 0-4 1z"/>'],
  coffee: ["#EEE2D6", "#6B4226", '<ellipse cx="9" cy="12" rx="4.5" ry="6.5" transform="rotate(-20 9 12)"/><ellipse cx="16" cy="12" rx="4" ry="6" transform="rotate(20 16 12)"/>'],
  pasta: ["#FBF0C9", "#C99A1E", '<path d="M4 6c2.5-2 4 2 6.5 0s4 2 6.5 0 3 0 3 0M4 11c2.5-2 4 2 6.5 0s4 2 6.5 0 3 0 3 0M4 16c2.5-2 4 2 6.5 0s4 2 6.5 0 3 0 3 0" stroke="#C99A1E" stroke-width="2.2" fill="none" stroke-linecap="round"/>'],
  grain: ["#F6EAD3", "#B07A2E", '<path d="M12 21V8M12 8c-2-1-3-3-3-5 2 0 3 2 3 5zm0 0c2-1 3-3 3-5-2 0-3 2-3 5zm0 5c-2-1-3.5-3-3.5-5 2 0 3.5 2 3.5 5zm0 0c2-1 3.5-3 3.5-5-2 0-3.5 2-3.5 5zm0 5c-2-1-3.5-3-3.5-5 2 0 3.5 2 3.5 5zm0 0c2-1 3.5-3 3.5-5-2 0-3.5 2-3.5 5z"/>'],
  ice: ["#DDEEF5", "#2F86B0", '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9" stroke="#2F86B0" stroke-width="2" stroke-linecap="round" fill="none"/>'],
  deli: ["#F8E1DA", "#B4513F", '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="5.5" fill="#F3B6A8"/><circle cx="10" cy="10.5" r=".9" fill="#fff"/><circle cx="14" cy="13" r=".9" fill="#fff"/>'],
  box: ["#E6EEF0", "#5E7B7F", '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/>'],
};

const byName: [string, string][] = [
  ["shrimp", "shrimp"], ["prawn", "shrimp"], ["scallop", "scallop"], ["salmon", "fish"], ["mahi", "fish"], ["snapper", "fish"], ["tuna", "fish"], ["wahoo", "fish"], ["fish", "fish"], ["lobster", "shrimp"],
  ["chicken", "chicken"], ["wing", "chicken"], ["lamb", "lamb"], ["prosciutto", "ham"], ["ham", "ham"], ["bacon", "ham"], ["mortadella", "deli"], ["salami", "deli"], ["bresaola", "deli"],
  ["lime", "lime"], ["lemon", "lime"], ["tomato", "tomato"], ["avocado", "avocado"], ["onion", "onion"], ["romaine", "lettuce"], ["lettuce", "lettuce"], ["greens", "lettuce"], ["herb", "lettuce"],
  ["egg", "eggs"], ["butter", "butter"], ["brie", "cheese"], ["cheddar", "cheese"], ["parmesan", "cheese"], ["comté", "cheese"], ["mozzarella", "cheese"], ["cheese", "cheese"], ["cream", "carton"], ["milk", "carton"],
  ["rosé", "rose"], ["rose", "rose"], ["champagne", "bubbly"], ["clicquot", "bubbly"], ["prosecco", "bubbly"], ["wine", "wine"], ["sauvignon", "wine"], ["cabernet", "wine"], ["pinot", "wine"],
  ["vodka", "spirit"], ["rum", "spirit"], ["gin", "spirit"], ["tequila", "spirit"], ["whisk", "spirit"],
  ["beer", "beer"], ["lager", "beer"], ["carib", "beer"], ["water", "water"], ["soda", "water"], ["juice", "carton"],
  ["baguette", "bread"], ["bread", "bread"], ["brioche", "bread"], ["croissant", "croissant"], ["coffee", "coffee"], ["spaghetti", "pasta"], ["pasta", "pasta"], ["rice", "grain"], ["flour", "grain"],
  ["ribeye", "steak"], ["strip", "steak"], ["tenderloin", "steak"], ["pork", "steak"], ["patties", "steak"], ["burger", "steak"], ["beef", "steak"], ["steak", "steak"],
];

const byCategory: Record<Category, string> = {
  produce: "lettuce", meat: "steak", seafood: "fish", dairy: "cheese", dry: "grain", bakery: "bread", beverage: "water", wine_spirits: "wine", frozen: "ice", supplies: "box",
};

function keyFor(name: string | undefined, category: Category): string {
  const n = (name ?? "").toLowerCase();
  for (const [k, v] of byName) if (n.includes(k)) return v;
  return byCategory[category] ?? "box";
}

/** The product's photo when it has one (small, lazy-loaded, cached for a year), with its icon underneath
 *  while it loads, with no signal, or if the photo can't be shown. */
export function ProductIcon({ category, name, size = 44, product }: { category: Category; name?: string; size?: number; product?: { id: string; photo?: string } }) {
  const [bg, fg, body] = PIC[keyFor(name, category)] ?? PIC.box;
  const [failed, setFailed] = useState(false);
  const src = product?.photo && !failed ? `/api/img/${encodeURIComponent(product.id)}?v=${product.photo}` : null;
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-[13px]" style={{ width: size, height: size, background: bg }} aria-hidden>
      <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill={fg} dangerouslySetInnerHTML={{ __html: body }} />
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- tiny pre-sized thumbnails, cached by our own route
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full bg-white object-contain p-0.5"
        />
      )}
    </span>
  );
}
