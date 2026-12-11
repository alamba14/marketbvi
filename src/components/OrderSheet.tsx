"use client";
// "Review order" in Shop (founder 11/12): a sheet that drags up over the Shop page, showing the order so far.
// Change quantities, remove items or empty the cart without leaving the Shop; "Go to checkout" opens Your order.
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
  const [confirmEmpty, setConfirmEmpty] = useState(false);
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
    if (!open) setConfirmEmpty(false);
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
        aria-label="Your order so far"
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
              <h2 className="font-display text-[22px] font-bold">Your order so far</h2>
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
                    <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                      <ProductIcon category={p.category} name={p.name} size={36} product={p} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold leading-tight">{p.name}</p>
                        <p className="text-[12.5px] text-mist tabular">
                          {usd(p.price)} / {p.unit} · {usd(p.price * line.qty)}
                        </p>
                        <button onClick={() => onQty(p.id, 0)} className="min-h-8 text-[13px] font-semibold text-coral">
                          Remove
                        </button>
                      </div>
                      <Stepper value={line.qty} zeroAsAdd={false} typeable unit={p.unit} onChange={(n) => onQty(p.id, n)} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <div className="mt-4 px-1">
            {confirmEmpty ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-white p-3">
                <span className="text-[14px]">Empty the whole cart and start again?</span>
                <span className="flex gap-2">
                  <button onClick={() => setConfirmEmpty(false)} className="min-h-11 rounded-xl px-3 font-semibold text-palm">
                    Keep
                  </button>
                  <button onClick={onEmpty} className="min-h-11 rounded-xl bg-coral px-3 font-semibold text-white">
                    Empty
                  </button>
                </span>
              </div>
            ) : (
              <button onClick={() => setConfirmEmpty(true)} className="min-h-11 text-[14px] font-semibold text-coral">
                Empty cart
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-line bg-white px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <div className="mb-2.5 flex items-baseline justify-between">
            <span className="text-mist">Goods so far</span>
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
