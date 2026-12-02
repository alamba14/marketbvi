"use client";
// Demo only: switch the property's card between a working and a declining one.
import { getRepo, type Actor } from "@/data/repo";
import { demoCards } from "@/data/mock/cardProcessor";

export function DemoCardButtons({ propertyId, actor }: { propertyId: string; actor: Actor }) {
  return (
    <div className="mt-2 flex gap-2 text-sm">
      <button onClick={() => getRepo().setCard(propertyId, demoCards.good, actor)} className="min-h-10 rounded-[14px] bg-sea px-3.5 outline-mango font-semibold">
        Demo: working card
      </button>
      <button onClick={() => getRepo().setCard(propertyId, demoCards.declining, actor)} className="min-h-10 rounded-[14px] bg-sea px-3.5 outline-mango font-semibold">
        Demo: declining card
      </button>
    </div>
  );
}
