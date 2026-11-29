"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { ProductIcon } from "@/components/ProductIcon";
import { Pill, Screen, Stepper, Title, cx } from "@/components/ui";
import { categoryLabel } from "@/components/labels";
import { usd } from "@/domain/money";
import type { Product, Vendor } from "@/domain/types";
import { useCart, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

/** Typo-tolerant-ish search: every word must appear (prefix of a word) in name, vendor or SKU. */
function matches(p: Product, vendor: Vendor | undefined, q: string) {
  if (!q.trim()) return true;
  const hay = `${p.name} ${vendor?.name ?? ""} ${p.sku}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export default function Shop() {
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);
  const { data: products = [] } = useRepo((r) => r.listProducts(propertyId), [propertyId]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const cart = useCart((s) => s.carts[propertyId]);
  const setQty = useCart((s) => s.setQty);

  const [q, setQ] = useState("");
  const [vendorFilter, setVendorFilter] = useState<string | "all">("all");
  const [groupBy, setGroupBy] = useState<"vendor" | "category">("vendor");

  const vendorById = useMemo(() => new Map(vendors.map((v) => [v.id, v])), [vendors]);
  const qtyOf = (id: string) => cart?.lines.find((l) => l.productId === id)?.qty ?? 0;

  const visible = products.filter((p) => (vendorFilter === "all" || p.vendorId === vendorFilter) && matches(p, vendorById.get(p.vendorId), q));
  const groups = new Map<string, Product[]>();
  for (const p of visible) {
    const key = groupBy === "vendor" ? vendorById.get(p.vendorId)?.name ?? "" : categoryLabel[p.category];
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }

  const lines = cart?.lines ?? [];
  const goods = lines.reduce((n, l) => n + (products.find((p) => p.id === l.productId)?.price ?? 0) * l.qty, 0);
  const vendorCount = new Set(lines.map((l) => products.find((p) => p.id === l.productId)?.vendorId)).size;

  return (
    <Screen>
      <Title kicker={property?.name} right={<AccountMenu />}>
        Shop
      </Title>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search limes, Carib, RiteWay…"
        className="mb-3 h-12 w-full rounded-xl border border-line bg-white px-4 text-[16px] outline-none focus:border-palm"
      />

      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {[{ id: "all", name: "All vendors" }, ...vendors].map((v) => (
          <button
            key={v.id}
            onClick={() => setVendorFilter(v.id)}
            className={cx("h-9 shrink-0 rounded-full px-4 text-sm font-semibold", vendorFilter === v.id ? "bg-ink text-white" : "border border-line bg-white text-ink/70")}
          >
            {v.name}
          </button>
        ))}
      </div>

      <div className="mb-4 flex items-center gap-1 text-sm">
        <span className="text-ink/55">Group by</span>
        {(["vendor", "category"] as const).map((g) => (
          <button key={g} onClick={() => setGroupBy(g)} className={cx("rounded-lg px-2 py-1 font-semibold", groupBy === g ? "bg-white text-palm" : "text-ink/55")}>
            {g}
          </button>
        ))}
      </div>

      {[...groups].map(([group, items]) => (
        <section key={group} className="mb-5">
          <h2 className="mb-2 text-lg font-bold">{group}</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
            {items.map((p) => {
              const out = p.availability === "out";
              return (
                <li key={p.id} className={cx("flex items-center gap-3 px-3 py-3", out && "opacity-60")}>
                  <ProductIcon category={p.category} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="truncate text-sm text-ink/60">
                      {groupBy === "category" && `${vendorById.get(p.vendorId)?.name} · `}
                      {p.pack}
                    </p>
                    <p className="mt-0.5 flex items-center gap-2 text-sm">
                      <span className="font-semibold tabular-nums">
                        {usd(p.price)}
                        <span className="font-normal text-ink/55">/{p.unit}</span>
                      </span>
                      {p.availability === "low" && <Pill tone="mango">Low</Pill>}
                      {out && <Pill tone="coral">Out</Pill>}
                      {p.catchWeight && <Pill>by weight</Pill>}
                    </p>
                  </div>
                  <Stepper value={qtyOf(p.id)} unit={p.unit} disabled={out} onChange={(n) => setQty(propertyId, p.id, n)} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {visible.length === 0 && <p className="py-10 text-center text-ink/60">Nothing matches &ldquo;{q}&rdquo;.</p>}

      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-10 px-4 pb-3">
          <Link href="/buyer/cart" className="mx-auto flex h-14 max-w-md items-center justify-between rounded-2xl bg-palm px-5 font-semibold text-white shadow-lg">
            <span>
              {lines.length} item{lines.length === 1 ? "" : "s"} · {vendorCount} vendor{vendorCount === 1 ? "" : "s"}
            </span>
            <span className="tabular-nums">{usd(goods)} → Your order</span>
          </Link>
        </div>
      )}
    </Screen>
  );
}
