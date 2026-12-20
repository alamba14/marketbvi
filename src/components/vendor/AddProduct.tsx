"use client";
// Products → + → One product: type it in (founder 20/12: the ways to add products sit behind the + button).
import { useState } from "react";
import { Button, Card, cx } from "@/components/ui";
import { categoryLabel } from "@/components/labels";
import type { Category } from "@/domain/types";

const CATS = Object.keys(categoryLabel) as Category[];
const input = "h-12 w-full rounded-xl bg-sea px-3 text-[16px] outline-none focus:ring-2 focus:ring-palm";
const label = "block text-[13.5px] font-semibold text-mist";

export function AddProduct({ vendorId, onAdded }: { vendorId: string; onAdded: (name: string) => void }) {
  const [f, setF] = useState({ name: "", pack: "", unit: "case", price: "", category: "dry" as Category });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = f.name.trim() && Number(f.price) > 0 && f.unit.trim();
  async function add() {
    setBusy(true);
    setError(null);
    try {
      const fields = { name: f.name.trim(), pack: f.pack.trim(), unit: f.unit.trim(), price: Number(f.price), category: f.category };
      const res = await fetch("/api/vendor/products", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vendorId, action: "add", fields }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error ?? "Couldn't save. Try again in a minute.");
      onAdded(fields.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <label className={label}>
        Name
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Limes" className={cx(input, "mt-1 font-normal text-ink")} autoFocus />
      </label>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className={label}>
          Pack
          <input value={f.pack} onChange={(e) => setF({ ...f, pack: e.target.value })} placeholder="Case 40 lb" className={cx(input, "mt-1 font-normal text-ink")} />
        </label>
        <label className={label}>
          Sold by
          <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="case, bottle, lb" className={cx(input, "mt-1 font-normal text-ink")} />
        </label>
        <label className={label}>
          Price
          <input value={f.price} inputMode="decimal" onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d.]/g, "") })} placeholder="0.00" className={cx(input, "mt-1 font-normal text-ink tabular")} />
        </label>
        <label className={label}>
          Type
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Category })} className={cx(input, "mt-1 font-normal text-ink")}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {categoryLabel[c]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p className="mt-3 font-semibold text-coral">{error}</p>}
      <Button full className="mt-4" disabled={!ok || busy} onClick={add}>
        {busy ? "Adding…" : "Add product"}
      </Button>
    </Card>
  );
}
