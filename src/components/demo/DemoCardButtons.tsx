"use client";
// Demo only: switch the property's card between a working and a declining one.
import { getRepo, type Actor } from "@/data/repo";
import { demoCards } from "@/data/mock/cardProcessor";

export function DemoCardButtons({ propertyId, actor }: { propertyId: string; actor: Actor }) {
  return (
    <div className="mt-2 flex gap-2 text-sm">
      <button onClick={() => getRepo().setCard(propertyId, demoCards.good, actor)} className="min-h-10 rounded-xl border border-line px-3 font-semibold">
        Demo: working card
      </button>
      <button onClick={() => getRepo().setCard(propertyId, demoCards.declining, actor)} className="min-h-10 rounded-xl border border-line px-3 font-semibold">
        Demo: declining card
      </button>
    </div>
  );
}
