"use client";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { OrderSheet } from "@/components/OrderSheet";
import { ProductIcon } from "@/components/ProductIcon";
import { Icon } from "@/components/Icon";
import { GroupHeading, Screen, Stepper, Title, cx } from "@/components/ui";
import { categoryLabel } from "@/components/labels";
import { usd } from "@/domain/money";
import type { Category, Product } from "@/domain/types";
import { useCart, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { queryWords, searchWords, wordsMatch } from "@/domain/search";
import { formatDay, todayISO } from "@/domain/dates";
import { activitySettings } from "@/domain/settings";
import { pingSearch } from "@/lib/activity";
import { usualText, usuals, type Usual } from "@/domain/usuals";

export default function Shop() {
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data: products = [] } = useRepo((r) => r.listProducts(propertyId), [propertyId]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  // My list: built from this kitchen's last 20 orders (src/domain/usuals.ts).
  const { data: pastVos = [] } = useRepo(
    async (r) =>
      [...(await r.listOrdersFull(propertyId))] // a copy: the repo's answer is shared with other screens
        .sort((a, b) => b.order.requestedDate.localeCompare(a.order.requestedDate))
        .slice(0, 20)
        .flatMap((f) => f.vendorOrders),
    [propertyId],
  );
  const cart = useCart((s) => s.carts[propertyId]);
  const setQty = useCart((s) => s.setQty);
  const clearCart = useCart((s) => s.clear);
  // "Review order" opens the order so far in a sheet over the Shop (founder 11/12), not the checkout page.
  const [reviewing, setReviewing] = useState(false);
  const closeReview = useCallback(() => setReviewing(false), []);

  const [q, setQ] = useState("");
  const [vendorFilter, setVendorFilter] = useState<string | "all">("all");
  const [groupBy, setGroupBy] = useState<"vendor" | "category">("category");
  // Within a chosen vendor, the type of product (founder 28/12: Gourmet Foods alone has 3,000+ products).
  const [typeFilter, setTypeFilter] = useState<Category | "all">("all");
  // Big catalogs: 30 per group until "Show all" (a search or a chip narrows it anyway).
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const PER_GROUP = 30;

  const vendorById = useMemo(() => new Map(vendors.map((v) => [v.id, v])), [vendors]);
  const mine = useMemo(() => usuals(pastVos, products), [pastVos, products]);
  const usualOf = useMemo(() => new Map<string, Usual>(mine.map((u) => [u.productId, u])), [mine]);
  const [tab, setTab] = useState<"mine" | "all" | null>(null);
  const showMine = mine.length > 0 && tab === "mine"; // founder 11/12: All products is the default tab
  const qtyById = useMemo(() => new Map((cart?.lines ?? []).map((l) => [l.productId, l.qty])), [cart]);
  const qtyOf = (id: string) => qtyById.get(id) ?? 0;

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  // Search forgives typos and plurals and knows kitchen words (src/domain/search.ts). The words of each product are
  // worked out once per catalog; typing stays smooth while the list catches up (useDeferredValue).
  const wordsOf = useMemo(() => new Map(products.map((p) => [p.id, searchWords(p, vendorById.get(p.vendorId)?.name ?? "")])), [products, vendorById]);
  const query = useDeferredValue(q);
  // One vendor chosen (Sort by Vendor): its products are grouped by type, with a row of type chips to narrow them.
  const oneVendor = !showMine && groupBy === "vendor" && vendorFilter !== "all" ? vendorById.get(vendorFilter) : undefined;
  const byVendor = showMine || (groupBy === "vendor" && !oneVendor);
  const vendorTypes = useMemo(() => {
    if (!oneVendor) return [];
    const n = new Map<Category, number>();
    for (const p of products) if (p.vendorId === oneVendor.id) n.set(p.category, (n.get(p.category) ?? 0) + 1);
    return (Object.keys(categoryLabel) as Category[]).filter((c) => n.has(c)).map((c) => ({ id: c, name: categoryLabel[c], count: n.get(c)! }));
  }, [oneVendor, products]);
  const vendorTotal = vendorTypes.reduce((n, t) => n + t.count, 0);
  const { visible, groups } = useMemo(() => {
    const words = queryWords(query);
    const hit = (p: Product) => wordsMatch(wordsOf.get(p.id) ?? [], words);
    const visible = showMine
      ? mine.map((u) => productById.get(u.productId)).filter((p): p is Product => !!p && hit(p))
      : products.filter(
          (p) => (vendorFilter === "all" || p.vendorId === vendorFilter || p.category === vendorFilter) && (!oneVendor || typeFilter === "all" || p.category === typeFilter) && hit(p),
        );
    const groups = new Map<string, Product[]>();
    for (const p of visible) {
      const key = byVendor ? vendorById.get(p.vendorId)?.name ?? "" : categoryLabel[p.category];
      const g = groups.get(key);
      if (g) g.push(p);
      else groups.set(key, [p]);
    }
    return { visible, groups };
  }, [query, wordsOf, showMine, mine, productById, products, vendorFilter, byVendor, vendorById, oneVendor, typeFilter]);

  // Activity: what people search for, and whether anything came up (nothing found in all products = something
  // kitchens want that no vendor lists). Written down once the words have stayed put for a moment.
  const searchAll = !showMine && vendorFilter === "all" && products.length > 0;
  const found = visible.length > 0;
  useEffect(() => {
    if (!searchAll || query.trim().length < 3) return;
    const t = setTimeout(() => pingSearch(query, found), activitySettings.searchSettleMs);
    return () => clearTimeout(t);
  }, [query, found, searchAll]);

  const lines = cart?.lines ?? [];
  const goods = lines.reduce((n, l) => n + (productById.get(l.productId)?.price ?? 0) * l.qty, 0);
  const vendorCount = new Set(lines.map((l) => productById.get(l.productId)?.vendorId)).size;

  const categories = useMemo(() => [...new Set(products.map((p) => p.category))], [products]);
  const keys = groupBy === "vendor" ? vendors.map((v) => ({ id: v.id, name: v.name })) : categories.map((c) => ({ id: c, name: categoryLabel[c] }));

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

      {mine.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1" role="tablist">
          {(["all", "mine"] as const).map((t) => {
            const on = (t === "mine") === showMine;
            return (
              <button key={t} role="tab" aria-selected={on} onClick={() => setTab(t)} className={cx("min-h-11 rounded-xl text-[15px] font-semibold", on ? "bg-palm text-white" : "text-palm")}>
                {t === "mine" ? `My list (${mine.length})` : "All products"}
              </button>
            );
          })}
        </div>
      )}
      {showMine ? (
        <p className="mt-2.5 text-[13.5px] text-mist">What your kitchen orders, most often first. Tap a usual amount to add it.</p>
      ) : (
      <>
      <div className="mt-3 mb-1.5 flex items-center gap-1.5 text-[14.5px]">
        <span className="mr-1 text-mist">Sort by</span>
        {(["category", "vendor"] as const).map((g) => (
          <button
            key={g}
            onClick={() => {
              setGroupBy(g);
              setVendorFilter("all");
            }}
            className={cx("min-h-11 rounded-full px-3 font-semibold", groupBy === g ? "bg-white text-ink shadow-[0_1px_2px_rgba(18,52,59,0.12)]" : "text-mist")}
          >
            {g === "category" ? "Type" : "Vendor"}
          </button>
        ))}
      </div>

      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pt-0.5 pb-1.5">
        {[{ id: "all", name: "All" }, ...keys].map((v) => (
          <button
            key={v.id}
            onClick={() => {
              setVendorFilter(v.id);
              setTypeFilter("all");
            }}
            className={cx("min-h-11 shrink-0 rounded-full px-3.5 text-[14.5px] font-medium", vendorFilter === v.id ? "bg-ink text-white" : "bg-white")}
          >
            {v.name}
          </button>
        ))}
      </div>
      {oneVendor && vendorTypes.length > 1 && (
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pt-1 pb-1.5" aria-label={`Types at ${oneVendor.name}`}>
          {[{ id: "all" as const, name: "All", count: vendorTotal }, ...vendorTypes].map((t) => (
            <button
              key={t.id}
              onClick={() => setTypeFilter(t.id)}
              aria-pressed={typeFilter === t.id}
              className={cx(
                "min-h-11 shrink-0 rounded-full px-3.5 text-[14px] font-semibold",
                typeFilter === t.id ? "bg-palm text-white" : "text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]",
              )}
            >
              {t.name} <span className={cx("font-normal", typeFilter === t.id ? "text-white/80" : "text-mist")}>{t.count.toLocaleString("en-US")}</span>
            </button>
          ))}
        </div>
      )}
      {oneVendor && (
        <p className="mt-0.5 text-[13.5px] text-mist">
          {oneVendor.name} · {oneVendor.minimumOrder ? `${usd(oneVendor.minimumOrder)} minimum` : "No minimum"}
        </p>
      )}
      </>
      )}

      {[...groups].map(([group, items]) => {
        const vendor = byVendor ? vendors.find((v) => v.name === group) : undefined;
        return (
          <section key={group}>
            <GroupHeading right={vendor ? (vendor.minimumOrder ? `${usd(vendor.minimumOrder)} minimum` : "No minimum") : `${items.length} item${items.length === 1 ? "" : "s"}`}>{group}</GroupHeading>
            <ul className="my-1.5">
              {(expanded.has(group) || showMine ? items : items.slice(0, PER_GROUP)).map((p) => (
                <ShopRow
                  key={p.id}
                  p={p}
                  qty={qtyOf(p.id)}
                  usual={usualOf.get(p.id)}
                  vendorName={byVendor || oneVendor ? undefined : (vendorById.get(p.vendorId)?.name ?? "")}
                  showMine={showMine}
                  propertyId={propertyId}
                  setQty={setQty}
                />
              ))}
            </ul>
            {items.length > PER_GROUP && !expanded.has(group) && !showMine && (
              <button onClick={() => setExpanded(new Set([...expanded, group]))} className="mt-1 min-h-11 w-full rounded-2xl bg-white text-[15px] font-semibold text-palm">
                Show all {items.length} in {group}
              </button>
            )}
          </section>
        );
      })}
      {visible.length === 0 &&
        (showMine ? (
          <p className="py-6 text-mist">
            Nothing on your list matches &ldquo;{q}&rdquo;.{" "}
            <button onClick={() => setTab("all")} className="font-semibold text-palm underline underline-offset-[3px]">
              Search all products
            </button>
          </p>
        ) : (
          <p className="py-6 text-mist">Nothing matches &ldquo;{q}&rdquo;. Try a vendor name or a category.</p>
        ))}

      {lines.length > 0 && (
        <button
          onClick={() => setReviewing(true)}
          aria-haspopup="dialog"
          className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] left-1/2 z-30 flex w-[min(440px,calc(100%-24px))] -translate-x-1/2 items-center justify-between gap-3 rounded-[18px] bg-ink px-[18px] py-4 text-[15px] text-white shadow-[0_10px_30px_rgba(18,52,59,0.3)]"
        >
          <span className="whitespace-nowrap">
            {lines.length} item{lines.length === 1 ? "" : "s"}
            <span className="max-[380px]:hidden">, {vendorCount} vendor{vendorCount === 1 ? "" : "s"}</span>
          </span>
          <b className="text-[16px] whitespace-nowrap">Review order</b>
          <span className="tabular">{usd(goods)}</span>
        </button>
      )}
      <OrderSheet
        open={reviewing}
        onClose={closeReview}
        lines={lines}
        products={products}
        vendors={vendors}
        onQty={(id, n) => setQty(propertyId, id, n)}
        onEmpty={() => clearCart(propertyId)}
        checkoutHref="/buyer/cart"
      />
      {products.some((p) => p.photo) && (
        <p className="mt-6 pb-2 text-center text-[12px] text-mist">
          Some product photos from <a href="https://world.openfoodfacts.org" className="underline">Open Food Facts</a>, CC BY-SA.
        </p>
      )}
    </Screen>
  );
}

/** One product row. Memoised: adding one item to the cart (or the 15 s refresh) redraws only the rows that changed,
 *  not every row on the screen (up to ~600 with every group open). */
const ShopRow = memo(function ShopRow({ p, qty, usual, vendorName, showMine, propertyId, setQty }: {
  p: Product;
  qty: number;
  usual: Usual | undefined;
  /** Shown before the pack when the list is grouped by type. */
  vendorName: string | undefined;
  showMine: boolean;
  propertyId: string;
  setQty: (propertyId: string, productId: string, qty: number) => void;
}) {
  const out = p.availability === "out";
  const inCart = qty > 0;
  return (
    <li className={cx("-mx-2 flex items-center gap-3 border-b border-line px-2 py-3.5", out && "opacity-50", inCart && "rounded-xl border-transparent bg-palm-soft/50")}>
      <ProductIcon category={p.category} name={p.name} size={42} product={p} />
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-semibold">{p.name}</p>
        <p className="text-[13.5px] text-mist">
          {vendorName !== undefined && `${vendorName}, `}
          {p.pack}
          {p.availability === "low" && <span className="font-semibold text-mango-ink">, running low</span>}
          {out && ", back soon"}
          {p.catchWeight && ", by weight"}
          {inCart && (
            <span className="font-semibold text-ink tabular">
              {" "}
              · {usd(p.price)}/{p.unit}
            </span>
          )}
        </p>
        {usual && (
          <p className="text-[13px] font-medium text-palm">
            {usualText(usual, p.unit)}
            {showMine && (usual.lastDate >= todayISO() ? ` · on order for ${formatDay(usual.lastDate)}` : ` · last ${formatDay(usual.lastDate)}`)}
          </p>
        )}
      </div>
      <div className={cx("text-right", inCart && "hidden")}>
        <p className="font-semibold tabular">{usd(p.price)}</p>
        <p className="text-[12px] text-mist">/{p.unit}</p>
      </div>
      {usual && qty === 0 && !out ? (
        <button
          onClick={() => setQty(propertyId, p.id, usual.usualQty)}
          aria-label={`Add your usual ${usual.usualQty} ${p.unit}`}
          className="min-h-11 min-w-11 rounded-xl bg-palm px-3 text-[15px] font-semibold text-white tabular"
        >
          + {usual.usualQty}
        </button>
      ) : (
        <Stepper value={qty} disabled={out} unit={qty ? p.unit : undefined} typeable onChange={(n) => setQty(propertyId, p.id, n)} />
      )}
    </li>
  );
});
