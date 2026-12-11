"use client";
// Order desk, trial without cards (founder 11/12): every MarketBVI charge is recorded as owed per kitchen.
// When a kitchen's wire arrives, tick the charges it pays, type the reference and mark them paid.
// "Download records" gives every charge (owed and paid) as a CSV for the books.
import { useState } from "react";
import { Card, cx } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay, formatTimestamp } from "@/domain/dates";
import { usd } from "@/domain/money";
import type { CardCharge, Property } from "@/domain/types";

const label = (c: CardCharge) =>
  c.kind === "order" ? `${c.orderId} · ${c.deliveryDate && formatDay(c.deliveryDate)}` : c.kind === "transport" ? `${c.orderId} · extra run · ${c.deliveryDate && formatDay(c.deliveryDate)}` : `Weekly adjustment · ${c.weekOf && formatDay(c.weekOf)}`;

export function BankTransfers({ charges, props, actor, onDone }: { charges: CardCharge[]; props: Property[]; actor: { who: string }; onDone: (msg: string) => void }) {
  const owed = charges.filter((c) => c.status === "owed" && c.amount !== 0);
  const byProp = props.map((p) => ({ p, items: owed.filter((c) => c.propertyId === p.id) })).filter((g) => g.items.length);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [ref, setRef] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  function csv() {
    const rows = [["Charge", "Kitchen", "Kind", "Order", "Delivery day / week", "Service", "Transport", "Freight", "Amount", "Status", "Recorded", "Paid on", "Transfer reference", "Recorded by"]];
    for (const c of [...charges].sort((a, b) => a.lastAttemptAt.localeCompare(b.lastAttemptAt)))
      rows.push([c.id, props.find((p) => p.id === c.propertyId)?.name ?? c.propertyId, c.kind, c.orderId ?? "", c.deliveryDate ?? c.weekOf ?? "", c.service.toFixed(2), c.gunCreek.toFixed(2), c.freight.toFixed(2), c.amount.toFixed(2), c.status, c.lastAttemptAt, c.paidAt ?? "", c.paidRef ?? "", c.paidBy ?? ""]);
    const text = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = `MarketBVI charges ${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <section>
      <h2 className="mt-8 text-xl font-bold">Bank transfers</h2>
      <p className="text-sm text-mist">Trial: no cards. Each MarketBVI charge is recorded here as owed; mark it paid when the kitchen&apos;s transfer arrives.</p>
      {err && <p className="mt-2 text-sm font-semibold text-coral">{err}</p>}
      {byProp.length === 0 && <p className="mt-1 text-mist">Nothing owed.</p>}
      <ul className="mt-2 space-y-2">
        {byProp.map(({ p, items }) => {
          const sel = items.filter((c) => picked[c.id]);
          const total = items.reduce((n, c) => n + c.amount, 0);
          return (
            <li key={p.id}>
              <Card>
                <div className="flex items-baseline justify-between">
                  <p className="font-semibold">{p.name}</p>
                  <p className="font-semibold tabular-nums">{usd(total)} owed</p>
                </div>
                <ul className="mt-1.5 divide-y divide-line">
                  {items.map((c) => (
                    <li key={c.id}>
                      <label className="flex min-h-11 items-center gap-2.5 py-1.5 text-[14.5px]">
                        <input type="checkbox" checked={!!picked[c.id]} onChange={(e) => setPicked((s) => ({ ...s, [c.id]: e.target.checked }))} className="size-5 accent-palm" />
                        <span className="min-w-0 flex-1">
                          {label(c)}
                          <span className="block text-[12.5px] text-mist">recorded {formatTimestamp(c.lastAttemptAt)}</span>
                        </span>
                        <span className={cx("tabular-nums", c.amount < 0 && "text-palm")}>{c.amount < 0 ? `− ${usd(-c.amount)}` : usd(c.amount)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex gap-2">
                  <input
                    value={ref[p.id] ?? ""}
                    onChange={(e) => setRef((s) => ({ ...s, [p.id]: e.target.value }))}
                    placeholder="Transfer reference"
                    className="min-h-11 min-w-0 flex-1 rounded-xl bg-sea px-3"
                  />
                  <button
                    disabled={!sel.length}
                    onClick={async () => {
                      setErr(null);
                      try {
                        const n = await getRepo().markChargesPaid(sel.map((c) => c.id), ref[p.id] ?? "", actor);
                        setPicked({});
                        setRef((s) => ({ ...s, [p.id]: "" }));
                        onDone(`${n} charge${n === 1 ? "" : "s"} marked paid: ${usd(sel.reduce((t, c) => t + c.amount, 0))}`);
                      } catch (e) {
                        setErr(e instanceof Error ? e.message : "Something went wrong");
                      }
                    }}
                    className="min-h-11 rounded-xl bg-palm px-3 text-sm font-semibold text-white disabled:opacity-40"
                  >
                    Mark paid{sel.length ? ` (${usd(sel.reduce((t, c) => t + c.amount, 0))})` : ""}
                  </button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <button onClick={csv} disabled={!charges.length} className="mt-2 min-h-11 rounded-xl px-4 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)] disabled:opacity-40">
        Download records (CSV)
      </button>
    </section>
  );
}
