"use client";
// "Review order" in Shop (founder 11/12): a sheet that drags up over the Shop page, showing the order.
// Change quantities, swipe an item left to remove it (trash), or empty the cart, without leaving the Shop;
// "Go to checkout" opens Your order.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { ProductIcon } from "@/components/ProductIcon";
import { Stepper, cx } from "@/components/ui";
import { usd } from "@/domain/money";
import type { CartLine, Product, Vendor } from "@/domain/types";

export function OrderSheet({
  open,
  onClose,
  lines,
  products,
  vendors,
  onQty,
  onEmpty,
  checkoutHref,
}: {
  open: boolean;
  onClose: () => void;
  lines: CartLine[];
  products: Product[];
  vendors: Vendor[];
  onQty: (productId: string, qty: number) => void;
  onEmpty: () => void;
  checkoutHref: string;
}) {
  const [swiped, setSwiped] = useState<string | null>(null); // the one item showing its trash button
  const [drag, setDrag] = useState(0); // px pulled down
  const start = useRef<number | null>(null);

  // Esc closes; the page behind doesn't scroll while the sheet is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);
  useEffect(() => {
    if (!open) setSwiped(null);
  }, [open]);
  // Emptied from inside the sheet: nothing left to review.
  useEffect(() => {
    if (open && lines.length === 0) onClose();
  }, [open, lines.length, onClose]);

  const byId = new Map(products.map((p) => [p.id, p]));
  const groups = vendors
    .map((v) => ({
      vendor: v,
      items: lines.map((l) => ({ line: l, p: byId.get(l.productId) })).filter((x): x is { line: CartLine; p: Product } => x.p?.vendorId === v.id),
    }))
    .filter((g) => g.items.length);
  const goods = lines.reduce((n, l) => n + (byId.get(l.productId)?.price ?? 0) * l.qty, 0);

  // Drag the handle down to close.
  const onDown = (e: React.PointerEvent) => {
    start.current = e.clientY;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => start.current !== null && setDrag(Math.max(0, e.clientY - start.current));
  const onUp = () => {
    if (drag > 90) onClose();
    start.current = null;
    setDrag(0);
  };

  return (
    <div className={cx("fixed inset-0 z-50", open ? "" : "pointer-events-none")} aria-hidden={!open}>
      <div onClick={onClose} className={cx("absolute inset-0 bg-ink/40 transition-opacity duration-200", open ? "opacity-100" : "opacity-0")} />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Your order"
        style={{ transform: open ? `translateY(${drag}px)` : "translateY(100%)" }}
        className={cx(
          "absolute bottom-0 left-1/2 flex max-h-[88dvh] w-full max-w-md -translate-x-1/2 flex-col rounded-t-[24px] bg-sea shadow-[0_-10px_30px_rgba(18,52,59,0.25)]",
          start.current === null && "transition-transform duration-300 ease-out",
        )}
      >
        <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className="cursor-grab touch-none px-5 pt-2.5 pb-1">
          <div className="mx-auto h-1.5 w-11 rounded-full bg-ink/20" />
          <div className="mt-2.5 flex items-center justify-between">
            <div>
              <h2 className="font-display text-[22px] font-bold">Your order</h2>
              <p className="text-[13.5px] text-mist">
                {lines.length} item{lines.length === 1 ? "" : "s"}, {groups.length} vendor{groups.length === 1 ? "" : "s"}
              </p>
            </div>
            <button onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-white text-ink">
              <Icon name="x" size={20} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3">
          {groups.map(({ vendor, items }) => {
            const sub = items.reduce((n, x) => n + x.p.price * x.line.qty, 0);
            const short = vendor.minimumOrder > 0 && sub < vendor.minimumOrder;
            return (
              <div key={vendor.id} className="mt-3">
                <div className="flex items-baseline justify-between px-1">
                  <h3 className="font-semibold">{vendor.name}</h3>
                  <span className="text-[13.5px] text-mist tabular">{usd(sub)}</span>
                </div>
                {short && (
                  <p className="px-1 text-[13px] text-coral">
                    {usd(vendor.minimumOrder - sub)} more to reach {vendor.name}&apos;s {usd(vendor.minimumOrder)} minimum
                  </p>
                )}
                <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-2xl bg-white">
                  {items.map(({ line, p }) => (
                    <SwipeRow key={p.id} open={swiped === p.id} onOpen={(o) => setSwiped(o ? p.id : null)} onDelete={() => onQty(p.id, 0)} name={p.name}>
                      <ProductIcon category={p.category} name={p.name} size={36} product={p} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold leading-tight">{p.name}</p>
                        <p className="text-[12.5px] text-mist tabular">
                          {usd(p.price)} / {p.unit} · {usd(p.price * line.qty)}
                        </p>
                      </div>
                      <Stepper value={line.qty} zeroAsAdd={false} typeable unit={p.unit} onChange={(n) => onQty(p.id, n)} />
                    </SwipeRow>
                  ))}
                </ul>
              </div>
            );
          })}

          <div className="mt-4 flex items-center justify-between px-1">
            <span className="text-[12.5px] text-mist">Swipe an item left to remove it.</span>
            <button onClick={onEmpty} className="min-h-11 rounded-xl px-3 text-[14px] font-semibold text-coral shadow-[inset_0_0_0_1.5px_var(--color-coral)]">
              Empty cart
            </button>
          </div>
        </div>

        <div className="border-t border-line bg-white px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <div className="mb-2.5 flex items-baseline justify-between">
            <span className="text-mist">Goods</span>
            <span className="font-display text-[20px] font-bold tabular">{usd(goods)}</span>
          </div>
          <Link href={checkoutHref} className="flex min-h-12 items-center justify-center rounded-2xl bg-palm text-[16px] font-semibold text-white">
            Go to checkout
          </Link>
          <p className="mt-1.5 text-center text-[12.5px] text-mist">Pick the day and see delivery charges at checkout.</p>
        </div>
      </section>
    </div>
  );
}

const TRASH_W = 76; // px the row slides to show the trash button

/** A list row that slides left to show a trash button; tapping the trash removes the item. */
function SwipeRow({ open, onOpen, onDelete, name, children }: { open: boolean; onOpen: (open: boolean) => void; onDelete: () => void; name: string; children: React.ReactNode }) {
  const [dx, setDx] = useState<number | null>(null); // live offset while dragging
  const g = useRef<{ x: number; y: number; id: number; horizontal: boolean | null } | null>(null);
  const dragged = useRef(false); // the click that follows a swipe is not a tap
  const base = open ? -TRASH_W : 0;
  const onDown = (e: React.PointerEvent) => {
    dragged.current = false;
    g.current = { x: e.clientX, y: e.clientY, id: e.pointerId, horizontal: null };
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (s.horizontal === null) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      s.horizontal = Math.abs(mx) > Math.abs(my);
      if (!s.horizontal) return; // a scroll: leave it to the list
      e.currentTarget.setPointerCapture(s.id);
    }
    if (s.horizontal) setDx(Math.min(0, Math.max(-TRASH_W - 24, base + mx)));
  };
  const onUp = () => {
    if (g.current?.horizontal && dx !== null) {
      dragged.current = true;
      onOpen(dx < -TRASH_W / 2);
    }
    g.current = null;
    setDx(null);
  };
  const x = dx ?? base;
  return (
    <li className="relative overflow-hidden">
      <button
        onClick={onDelete}
        tabIndex={open ? 0 : -1}
        aria-label={`Remove ${name}`}
        className="absolute inset-y-0 right-0 flex items-center justify-center bg-coral text-white"
        style={{ width: TRASH_W, visibility: x < 0 ? "visible" : "hidden" }}
      >
        <Icon name="trash" size={24} />
      </button>
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(e) => {
          // After a swipe, or a tap on an open row (which closes it), the tap doesn't reach the stepper.
          if (dragged.current) {
            dragged.current = false;
            e.stopPropagation();
            return;
          }
          if (open && dx === null) {
            e.stopPropagation();
            onOpen(false);
          }
        }}
        style={{ transform: `translateX(${x}px)` }}
        className={cx("relative flex touch-pan-y items-center gap-3 bg-white px-3 py-2.5", dx === null && "transition-transform duration-200")}
      >
        {children}
      </div>
    </li>
  );
}
