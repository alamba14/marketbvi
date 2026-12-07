"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ProductIcon } from "@/components/ProductIcon";
import { Icon } from "@/components/Icon";
import { GroupHeading, Screen, Stepper, Title, cx } from "@/components/ui";
import { categoryLabel } from "@/components/labels";
import { usd } from "@/domain/money";
import type { Product, Vendor } from "@/domain/types";
import { useCart, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { searchMatches } from "@/domain/search";

/** Search forgives typos and plurals and knows kitchen words (src/domain/search.ts). */
function matches(p: Product, vendor: Vendor | undefined, q: string) {
  return searchMatches(p, vendor?.name ?? "", q);
}

export default function Shop() {
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data: products = [] } = useRepo((r) => r.listProducts(propertyId), [propertyId]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const cart = useCart((s) => s.carts[propertyId]);
  const setQty = useCart((s) => s.setQty);

  const [q, setQ] = useState("");
  const [vendorFilter, setVendorFilter] = useState<string | "all">("all");
  const [groupBy, setGroupBy] = useState<"vendor" | "category">("category");
  // Big catalogs: 30 per group until "Show all" (a search or a chip narrows it anyway).
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const PER_GROUP = 30;

  const vendorById = useMemo(() => new Map(vendors.map((v) => [v.id, v])), [vendors]);
  const qtyOf = (id: string) => cart?.lines.find((l) => l.productId === id)?.qty ?? 0;

  const visible = products.filter((p) => (vendorFilter === "all" || p.vendorId === vendorFilter || p.category === vendorFilter) && matches(p, vendorById.get(p.vendorId), q));
  const groups = new Map<string, Product[]>();
  for (const p of visible) {
    const key = groupBy === "vendor" ? vendorById.get(p.vendorId)?.name ?? "" : categoryLabel[p.category];
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }

  const lines = cart?.lines ?? [];
  const goods = lines.reduce((n, l) => n + (products.find((p) => p.id === l.productId)?.price ?? 0) * l.qty, 0);
  const vendorCount = new Set(lines.map((l) => products.find((p) => p.id === l.productId)?.vendorId)).size;

  const keys = groupBy === "vendor" ? vendors.map((v) => ({ id: v.id, name: v.name })) : [...new Set(products.map((p) => p.category))].map((c) => ({ id: c, name: categoryLabel[c] }));

  return (
    <Screen>
      <Title sub="Every vendor, one order.">Shop</Title>

      <label className="flex items-center gap-2.5 rounded-2xl bg-white px-3.5 text-mist">
        <Icon name="search" size={20} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Salmon, limes, Prosecco…"
          aria-label="Search products"
          className="h-[50px] flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-mist"
        />
      </label>

      <div className="mt-3 mb-1.5 flex items-center gap-1.5 text-[14.5px]">
        <span className="mr-1 text-mist">Sort by</span>
        {(["category", "vendor"] as const).map((g) => (
          <button
            key={g}
            onClick={() => {
              setGroupBy(g);
              setVendorFilter("all");
            }}
            className={cx("min-h-9 rounded-full px-3 font-semibold", groupBy === g ? "bg-white text-ink shadow-[0_1px_2px_rgba(18,52,59,0.12)]" : "text-mist")}
          >
            {g === "category" ? "Type" : "Vendor"}
          </button>
        ))}
      </div>

      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pt-0.5 pb-1.5">
        {[{ id: "all", name: "All" }, ...keys].map((v) => (
          <button
            key={v.id}
            onClick={() => setVendorFilter(v.id)}
            className={cx("min-h-10 shrink-0 rounded-full px-3.5 text-[14.5px] font-medium", vendorFilter === v.id ? "bg-ink text-white" : "bg-white")}
          >
            {v.name}
          </button>
        ))}
      </div>

      {[...groups].map(([group, items]) => {
        const vendor = groupBy === "vendor" ? vendors.find((v) => v.name === group) : undefined;
        return (
          <section key={group}>
            <GroupHeading right={vendor ? (vendor.minimumOrder ? `${usd(vendor.minimumOrder)} minimum` : "No minimum") : `${items.length} item${items.length === 1 ? "" : "s"}`}>{group}</GroupHeading>
            <ul className="my-1.5">
              {(expanded.has(group) ? items : items.slice(0, PER_GROUP)).map((p) => {
                const out = p.availability === "out";
                return (
                  <li key={p.id} className={cx("flex items-center gap-3 border-b border-line py-3.5", out && "opacity-50")}>
                    <ProductIcon category={p.category} name={p.name} size={42} product={p} />
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug font-semibold">{p.name}</p>
                      <p className="text-[13.5px] text-mist">
                        {groupBy === "category" && `${vendorById.get(p.vendorId)?.name}, `}
                        {p.pack}
                        {p.availability === "low" && ", running low"}
                        {out && ", back soon"}
                        {p.catchWeight && ", by weight"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular">{usd(p.price)}</p>
                      <p className="text-[12px] text-mist">/{p.unit}</p>
                    </div>
                    <Stepper value={qtyOf(p.id)} disabled={out} unit={qtyOf(p.id) ? p.unit : undefined} typeable onChange={(n) => setQty(propertyId, p.id, n)} />
                  </li>
                );
              })}
            </ul>
            {items.length > PER_GROUP && !expanded.has(group) && (
              <button onClick={() => setExpanded(new Set([...expanded, group]))} className="mt-1 min-h-11 w-full rounded-2xl bg-white text-[15px] font-semibold text-palm">
                Show all {items.length} in {group}
              </button>
            )}
          </section>
        );
      })}
      {visible.length === 0 && <p className="py-6 text-mist">Nothing matches &ldquo;{q}&rdquo;. Try a vendor name or a category.</p>}

      {lines.length > 0 && (
        <Link
          href="/buyer/cart"
          className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] left-1/2 z-30 flex w-[min(440px,calc(100%-24px))] -translate-x-1/2 items-center justify-between rounded-[18px] bg-ink px-[18px] py-4 text-[15px] text-white shadow-[0_10px_30px_rgba(18,52,59,0.3)]"
        >
          <span>
            {lines.length} item{lines.length === 1 ? "" : "s"}, {vendorCount} vendor{vendorCount === 1 ? "" : "s"}
          </span>
          <b className="text-[16px]">Review order</b>
          <span className="tabular">{usd(goods)}</span>
        </Link>
      )}
      {products.some((p) => p.photo) && (
        <p className="mt-6 pb-2 text-center text-[12px] text-mist">
          Some product photos from <a href="https://world.openfoodfacts.org" className="underline">Open Food Facts</a>, CC BY-SA.
        </p>
      )}
    </Screen>
  );
}
