"use client";
// Until the card processor is connected, the order desk records each property's card from the setup form:
// brand and last 4 digits only — never the full number (CLAUDE.md). Changing it needs a two-step code.
import { useState } from "react";
import { TwoStepGate } from "@/components/TwoStep";
import { Button, Card } from "@/components/ui";
import { getRepo, type Actor } from "@/data/repo";
import type { Property } from "@/domain/types";
import { useRepo } from "@/state/useRepo";

function PropertyCard({ property, actor }: { property: Property; actor: Actor }) {
  const { data: card } = useRepo((r) => r.getCard(property.id), [property.id]);
  const [open, setOpen] = useState(false);
  const [brand, setBrand] = useState("Visa");
  const [last4, setLast4] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-2">
        <span>
          <b className="block">{property.name}</b>
          <span className="text-[13.5px] text-mist">{card ? `${card.brand} •••• ${card.last4}` : "No card on file"}</span>
        </span>
        {!open && (
          <button onClick={() => setOpen(true)} className="min-h-11 rounded-xl px-3 text-[14.5px] font-semibold text-palm">
            {card ? "Change" : "Record card"}
          </button>
        )}
      </div>
      {open && (
        <TwoStepGate what="change a card on file">
          <div className="mt-2 space-y-2 rounded-2xl bg-sea p-3">
            <div className="flex gap-2">
              <select value={brand} onChange={(e) => setBrand(e.target.value)} className="min-h-12 flex-1 rounded-[14px] bg-white px-3">
                {["Visa", "Mastercard", "Amex"].map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
              <input value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="Last 4" aria-label="Last 4 digits" className="min-h-12 w-28 rounded-[14px] bg-white px-3 text-center tabular" />
            </div>
            <p className="text-[13px] text-mist">Only the brand and last 4 digits, from the setup form. Never type the full card number.</p>
            {error && <p className="text-[14px] font-semibold text-coral">{error}</p>}
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={last4.length !== 4}
                onClick={async () => {
                  setError(null);
                  try {
                    await getRepo().setCard(property.id, { brand, last4, token: `manual-${property.id}-${last4}` }, actor);
                    setOpen(false);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Couldn't save");
                  }
                }}
              >
                Save card
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </TwoStepGate>
      )}
    </li>
  );
}

export function CardsOnFile({ actor }: { actor: Actor }) {
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  return (
    <>
      <h2 className="mt-8 text-xl font-bold">Cards on file</h2>
      <p className="text-sm text-mist">For MarketBVI&rsquo;s own charges. Until online card entry opens, record the card from the setup form here.</p>
      <Card className="mt-2">
        <ul className="divide-y divide-line">
          {props.map((p) => (
            <PropertyCard key={p.id} property={p} actor={actor} />
          ))}
        </ul>
      </Card>
    </>
  );
}
