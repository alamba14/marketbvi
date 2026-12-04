"use client";
// Until the card processor is connected, the order desk records each property's card from the setup form:
// brand and last 4 digits only — never the full number (CLAUDE.md). Changing it needs a two-step code.
import { useState } from "react";
import { TwoStepGate } from "@/components/TwoStep";
import { Button, Card } from "@/components/ui";
import { getRepo, type Actor } from "@/data/repo";
import type { Property } from "@/domain/types";
import { useRepo } from "@/state/useRepo";
import { dataSource } from "@/lib/supabase";
import { useCan } from "@/state/useCan";

/** The boat / receiving phone the driver calls from Gun Creek (live app; admins). */
function BoatPhone({ property }: { property: Property }) {
  const admin = useCan("admin");
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(property.phone ?? "");
  const [saved, setSaved] = useState(property.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  if (!editing)
    return (
      <span className="block text-[13.5px] text-mist">
        Boat phone: {saved || "not set"}{" "}
        {dataSource === "supabase" && admin && (
          <button onClick={() => setEditing(true)} className="min-h-11 font-semibold text-palm">
            {saved ? "Change" : "Add"}
          </button>
        )}
      </span>
    );
  return (
    <TwoStepGate what="change a boat phone">
    <span className="mt-1 flex flex-wrap items-center gap-2">
      <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="340 1234" aria-label="Boat phone" className="min-h-11 w-36 rounded-[14px] bg-sea px-3" />
      <button
        onClick={async () => {
          setError(null);
          const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "propertyPhone", propertyId: property.id, phone }) });
          const body = await res.json();
          if (!res.ok) return setError(body.error);
          setSaved(phone.trim() ? phone : "");
          setEditing(false);
        }}
        className="min-h-11 rounded-xl bg-palm px-3 text-[14px] font-semibold text-white"
      >
        Save
      </button>
      {error && <span className="text-[13px] text-coral">{error}</span>}
    </span>
    </TwoStepGate>
  );
}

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
          <span className="block text-[13.5px] text-mist">Card: {card ? `${card.brand} •••• ${card.last4}` : "none on file"}</span>
          <BoatPhone property={property} />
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
      <h2 className="mt-8 text-xl font-bold">Properties: card and boat phone</h2>
      <p className="text-sm text-mist">The card is for MarketBVI&rsquo;s own charges: until online card entry opens, record it from the setup form. The boat phone is what the driver calls from Gun Creek.</p>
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
