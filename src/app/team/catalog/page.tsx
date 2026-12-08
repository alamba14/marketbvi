"use client";
// Catalog import (MarketBVI admins): upload the vendor products CSV, check the preview, import.
// Same rules as `npm run catalog:import` (src/domain/catalogImport.ts).
import Link from "next/link";
import { useEffect, useState } from "react";
import { usd } from "@/domain/money";
import { formatTimestamp } from "@/domain/dates";
import { Icon } from "@/components/Icon";
import { Button, Card, Pill, Screen, SectionLabel, Title } from "@/components/ui";
import { dataSource } from "@/lib/supabase";
import { useRepo } from "@/state/useRepo";

interface Summary {
  preview: boolean;
  products: number;
  byVendor: Record<string, number>;
  newVendors: { id: string; name: string; toConfirm: boolean }[];
  skipped: { row: number; vendor: string; product: string; reason: string }[];
  flagged: number;
  flaggedSample: { id: string; name: string; note: string }[];
  result?: { products: number; vendorsAdded: number; removed: number };
}

export default function CatalogImport() {
  const { data: products = [] } = useRepo((r) => r.listProducts(""), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const [csv, setCsv] = useState<string | null>(null);
  const [file, setFile] = useState("");
  const [sum, setSum] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Vendors change their own prices now (8/12): rises over 20% in the last week, to double-check.
  const [rises, setRises] = useState<{ productId: string; vendor: string; name: string; pack: string; before: number; after: number; by: string; at: string }[]>([]);
  useEffect(() => {
    if (dataSource !== "supabase") return;
    fetch("/api/catalog/rises").then((r) => (r.ok ? r.json() : { rises: [] })).then((b) => setRises(b.rises ?? [])).catch(() => {});
  }, []);

  async function send(apply: boolean, text = csv) {
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/catalog/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ csv: text, apply }) });
      const body = await res.json().catch(() => ({ error: `The server didn't answer properly (${res.status}). Try again in a minute.` }));
      if (!res.ok) return setError(body.error ?? "Import failed. Try again in a minute.");
      setSum(body);
    } catch {
      setError("No connection to the server. Check the signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Catalog</Title>
        <Card className="text-mist">The demo has its own small catalog. On the live app, admins import vendor price lists here.</Card>
      </Screen>
    );

  const vName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;

  return (
    <Screen>
      <Link href="/team" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Orders
      </Link>
      <Title sub={`${products.length} products from ${new Set(products.map((p) => p.vendorId)).size} vendors live now.`}>Catalog</Title>
      {rises.length > 0 && (
        <Card className="mb-3 bg-sand">
          <p className="font-semibold">Prices up more than 20% this week</p>
          <p className="text-[13.5px] text-mist">Vendors changed these themselves. Call them if one looks like a typo.</p>
          <ul className="mt-2 space-y-1.5 text-[14.5px]">
            {rises.map((r) => (
              <li key={`${r.productId}${r.at}`}>
                <b>{r.vendor}</b>: {r.name} ({r.pack}) {usd(r.before)} → <b className="text-coral">{usd(r.after)}</b>
                <span className="block text-[13px] text-mist">{r.by}, {formatTimestamp(r.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <p className="font-semibold">Import a vendor price list</p>
        <p className="mt-1 text-[14px] text-mist">
          The products CSV (columns vendor, category, sku, product, size, pack_qty, unit_price, case_price, price_type). New products are added, existing ones updated by vendor and SKU. Nothing is deleted, and rows without a price are listed, not guessed.
        </p>
        <label className="mt-3 flex min-h-12 cursor-pointer items-center justify-center rounded-2xl bg-sea px-4 font-semibold text-palm">
          {file || "Choose the CSV file"}
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const text = await f.text();
              setFile(f.name);
              setCsv(text);
              setSum(null);
              send(false, text);
            }}
          />
        </label>
      </Card>

      {error && (
        <p className="my-3 rounded-xl bg-coral-soft px-3 py-2.5 text-[14px] font-semibold text-coral">
          {error}{" "}
          {csv && !busy && (
            <button onClick={() => send(false)} className="underline">
              Try again
            </button>
          )}
        </p>
      )}
      {busy && <p className="my-3 text-mist">Reading the file…</p>}

      {sum && (
        <>
          {sum.result ? (
            <p className="my-3 rounded-2xl bg-palm-soft px-4 py-3 text-palm">
              <b>Imported {sum.result.products} products.</b> {sum.result.vendorsAdded ? `${sum.result.vendorsAdded} new vendors added. ` : ""}
              {sum.result.removed ? `${sum.result.removed} demo products removed.` : ""} Chefs see them in Shop now.
            </p>
          ) : (
            <SectionLabel>Preview, nothing changed yet</SectionLabel>
          )}
          <ul className="rounded-card bg-white px-4">
            {Object.entries(sum.byVendor)
              .sort((a, b) => b[1] - a[1])
              .map(([v, n]) => (
                <li key={v} className="flex items-center justify-between border-b border-line py-3 last:border-b-0">
                  <span>
                    {sum.newVendors.find((x) => x.id === v)?.name ?? vName(v)}{" "}
                    {sum.newVendors.some((x) => x.id === v) && <Pill tone="mango">New vendor</Pill>}
                  </span>
                  <b className="tabular">{n}</b>
                </li>
              ))}
          </ul>
          {sum.newVendors.some((v) => v.toConfirm) && (
            <p className="mt-2 text-[13.5px] text-mist">New vendors get placeholder drop points, delivery days and minimums. Confirm them at the setup visit.</p>
          )}
          {sum.skipped.length > 0 && (
            <>
              <SectionLabel>Not imported ({sum.skipped.length})</SectionLabel>
              <ul className="rounded-card bg-white px-4 text-[14px]">
                {sum.skipped.map((s) => (
                  <li key={s.row} className="border-b border-line py-2.5 last:border-b-0">
                    Row {s.row}, {s.vendor}: {s.product || "(no name)"} <span className="text-coral">— {s.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {sum.flagged > 0 && (
            <>
              <SectionLabel>Imported, price to check ({sum.flagged})</SectionLabel>
              <ul className="rounded-card bg-white px-4 text-[14px]">
                {sum.flaggedSample.map((f) => (
                  <li key={f.id} className="border-b border-line py-2.5 last:border-b-0">
                    <b className="font-semibold">{f.name}</b> <span className="text-mist">— {f.note}</span>
                  </li>
                ))}
                {sum.flagged > sum.flaggedSample.length && <li className="py-2.5 text-mist">and {sum.flagged - sum.flaggedSample.length} more</li>}
              </ul>
            </>
          )}
          {!sum.result && (
            <Button size="big" disabled={busy} onClick={() => send(true)}>
              Import {sum.products} products
            </Button>
          )}
        </>
      )}
    </Screen>
  );
}
