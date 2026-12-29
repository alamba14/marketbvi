"use client";
// Flow 2: pack and confirm. Used by the vendor app and by the order desk
// ("confirm for vendor"). The vendor sees every line BEFORE confirming.
import { qtyUnit } from "@/domain/words";
import { useMemo, useState } from "react";
import { getRepo, type Actor } from "@/data/repo";
import {
  changeCount,
  describeChange,
  confirmScreenStart,
  newDayOptions,
  normalizeLine,
  weighedNote,
  maxWeight,
  weighedLines,
  validateConfirmation,
  sameConfirmation,
  type ConfirmInput,
  type LineConfirmation,
} from "@/domain/confirm";
import { dayChip, formatDay, formatTime, friendlyTime } from "@/domain/dates";
import { boxLabel } from "@/domain/delivery";
import { usd } from "@/domain/money";
import { plannerSettings } from "@/domain/settings";
import type {
  LineChange,
  OrderLine,
  Product,
  Vendor,
  VendorOrder,
} from "@/domain/types";
import { PhotoInput } from "./PhotoInput";
import { ProductIcon } from "./ProductIcon";
import { Button, Card, Pill, Stepper, cx } from "./ui";

type ChangeKind = "out" | "swap" | "price";

export function ConfirmOrder({
  vo,
  vendor,
  products,
  propertyName,
  actor,
  onDone,
  canSetPrices = true,
}: {
  vo: VendorOrder;
  vendor: Vendor;
  products: Product[];
  propertyName: string;
  actor: Actor;
  onDone?: () => void;
  /** Packing staff can short, mark out and swap at the catalog price; only the vendor's office changes prices. */
  canSetPrices?: boolean;
}) {
  const [input, setInput] = useState<ConfirmInput>(() => confirmScreenStart(vo));
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [offerDay, setOfferDay] = useState(!!vo.newDayOffer);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const vendorProducts = useMemo(
    () =>
      products.filter(
        (p) => p.vendorId === vendor.id && p.availability !== "out",
      ),
    [products, vendor.id],
  );
  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  // Products this order already marks out of stock can't be offered as a swap.
  const outHere = new Set(vo.lines.filter((l) => input.lines[l.id]?.change?.kind === "out").map((l) => l.productId));
  const setLine = (id: string, c: LineConfirmation) =>
    setInput((s) => ({ ...s, lines: { ...s.lines, [id]: c } }));
  const preview: VendorOrder = {
    ...vo,
    newDayOffer: offerDay ? input.newDayOffer : null,
    lines: vo.lines.map((l) => ({
      ...l,
      ...normalizeLine(l, input.lines[l.id], !!productById.get(l.productId)?.catchWeight),
    })),
  };
  const final = { ...input, newDayOffer: offerDay ? input.newDayOffer : null };
  // Two sign-offs (the vendor asked for them): who signed first, and whether this send approves it.
  const twoStep = !!vendor.twoPersonConfirm && !actor.onBehalfOf;
  const draft = twoStep ? vo.confirmDraft ?? null : null;
  const mine = !!draft && draft.by === actor.who;
  const approving = !!draft && !mine && sameConfirmation(draft.input, final);
  const errors = validateConfirmation(vo, final, vendor, weighedLines(products));
  const n = changeCount(preview);
  const tickCount = vo.lines.filter((l) => ticked[l.id]).length;

  async function confirm() {
    setTried(true);
    if (errors.length) return;
    setSaving(true);
    setServerError(null);
    try {
      await getRepo().confirmVendorOrder(vendor.id, vo.id, final, actor);
      onDone?.();
    } catch (e) {
      setServerError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {twoStep && (
        <Card className={cx("mb-3", draft && !mine ? "bg-mango-soft" : "")}>
          {!draft ? (
            <p className="text-[15px]">
              <span className="font-semibold">Two sign-offs.</span> When you confirm, a second person at {vendor.name} approves it before it goes to {propertyName}.
            </p>
          ) : mine ? (
            <p className="text-[15px]">
              <span className="font-semibold">You confirmed this at {formatTime(new Date(draft.at))}.</span> Waiting for a second person at {vendor.name} to approve it. You can still change it.
            </p>
          ) : (
            <p className="text-[15px]">
              <span className="font-semibold">{draft.by} confirmed this at {formatTime(new Date(draft.at))}.</span> Check it and approve: it goes to {propertyName} when you do. If you change anything, it goes back to {draft.by} to approve.
            </p>
          )}
        </Card>
      )}
      <Card>
        <div className="flex items-end justify-between">
          <h2 className="text-lg font-bold">What to pack</h2>
          <span className="text-sm text-mist">
            {tickCount} of {vo.lines.length} ticked
          </span>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {preview.lines.map((l) => (
            <LineRow
              key={l.id}
              line={l}
              product={productById.get(l.productId)}
              conf={input.lines[l.id]}
              ticked={!!ticked[l.id]}
              onTick={() => setTicked((t) => ({ ...t, [l.id]: !t[l.id] }))}
              isOpen={open === l.id}
              onToggle={() => setOpen(open === l.id ? null : l.id)}
              onChange={(c) => setLine(l.id, c)}
              canSetPrices={canSetPrices}
              swapChoices={vendorProducts.filter((p) => p.id !== l.productId && !outHere.has(p.id))}
            />
          ))}
        </ul>
      </Card>

      <Card className="mt-3">
        <label className="flex min-h-11 items-center justify-between gap-3">
          <span className="font-semibold">
            Can&rsquo;t make {formatDay(vo.shipment.deliveryDate)}? Offer
            another day
          </span>
          <input
            type="checkbox"
            checked={offerDay}
            onChange={(e) => {
              setOfferDay(e.target.checked);
              if (e.target.checked && !input.newDayOffer)
                setInput((s) => ({
                  ...s,
                  newDayOffer: newDayOptions(vo, vendor)[0] ?? null,
                }));
            }}
            className="h-6 w-6 accent-palm"
          />
        </label>
        {offerDay && (
          <div className="mt-2 flex gap-2">
            {newDayOptions(vo, vendor).map((d) => {
              const c = dayChip(d);
              return (
                <button
                  key={d}
                  onClick={() => setInput((s) => ({ ...s, newDayOffer: d }))}
                  className={cx(
                    "flex h-14 w-16 flex-col items-center justify-center rounded-2xl",
                    input.newDayOffer === d ? "bg-palm text-white" : "bg-sea",
                  )}
                >
                  <span className="text-xs font-semibold opacity-80">
                    {c.top}
                  </span>
                  <span className="font-display font-bold">{c.bottom}</span>
                </button>
              );
            })}
          </div>
        )}
        <textarea
          value={input.vendorNote}
          onChange={(e) =>
            setInput((s) => ({ ...s, vendorNote: e.target.value }))
          }
          placeholder={`Note to ${propertyName} (optional)`}
          rows={2}
          className="mt-3 w-full rounded-lg border border-line bg-sea/40 px-3 py-2 text-[15px] outline-none outline-mango"
        />
      </Card>

      <Card className="mt-3">
        <h2 className="text-lg font-bold">Boxes</h2>
        {/* Founder 29/12: vendors that pack the next morning don't know the count at 1 pm. They count at the drop. */}
        <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-sea p-1" role="radiogroup" aria-label="When you count the boxes">
          {([
            [true, "I'll count when I pack"],
            [false, "Count now"],
          ] as const).map(([later, label]) => {
            const on = (input.boxesPacked == null) === later;
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() =>
                  setInput((s) =>
                    later
                      ? { ...s, boxesPacked: null, heavyBoxesPacked: null }
                      : { ...s, boxesPacked: vo.boxesPacked ?? vo.shipment.estBoxes, heavyBoxesPacked: vo.heavyBoxesPacked ?? vo.shipment.estHeavyBoxes },
                  )
                }
                className={cx("min-h-11 rounded-lg text-[14.5px] font-semibold", on ? "bg-palm text-white" : "text-palm")}
              >
                {label}
              </button>
            );
          })}
        </div>
        {input.boxesPacked == null ? (
          <p className="mt-2 text-sm text-mist">
            Enter the number of boxes when you mark them dropped at Speedy&rsquo;s. Until then {propertyName} sees our estimate: {vo.shipment.estBoxes} box{vo.shipment.estBoxes === 1 ? "" : "es"}.
          </p>
        ) : (
        <>
        <p className="mt-2 text-sm text-mist">
          Count every box and cooler. This number is checked again at{" "}
          {vo.shipment.route === "barge"
            ? "the barge dock and the kitchen."
            : vo.shipment.route === "vendor_delivers"
              ? "the hand-over and the kitchen."
              : vo.shipment.route === "speedys_spanish_town"
                ? "the drop, the ferry and Spanish Town."
                : "the drop, the ferry, Spanish Town and the kitchen."}
          {vo.boxesPacked == null && ` Our estimate: ${vo.shipment.estBoxes} (${vo.shipment.estHeavyBoxes} heavy).`}
        </p>
        <div className="mt-3 flex items-center justify-between">
          <span className="font-semibold">All boxes</span>
          <Stepper
            zeroAsAdd={false}
            value={input.boxesPacked}
            unit="boxes"
            onChange={(b) =>
              setInput((s) => ({
                ...s,
                boxesPacked: b,
                heavyBoxesPacked: Math.min(s.heavyBoxesPacked ?? 0, b),
              }))
            }
          />
        </div>
        {(vo.shipment.route === "speedys_gun_creek" || vo.shipment.route === "speedys_spanish_town") && (
          <div className="mt-2 flex items-center justify-between">
            <span>
              <span className="font-semibold">Of which heavy</span>
              <span className="block text-xs text-mist">
                Fish boxes and very big boxes (not drinks)
              </span>
            </span>
            <Stepper
              zeroAsAdd={false}
              value={input.heavyBoxesPacked ?? 0}
              max={input.boxesPacked}
              unit="heavy"
              onChange={(h) => setInput((s) => ({ ...s, heavyBoxesPacked: h }))}
            />
          </div>
        )}
        {input.boxesPacked > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-palm">
              Box labels
            </summary>
            <ul className="mt-1 space-y-0.5 font-mono text-[13px]">
              {Array.from(
                { length: Math.min(input.boxesPacked, 12) },
                (_, i) => (
                  <li key={i}>{boxLabel(vo, propertyName, i + 1, input.boxesPacked!)}</li>
                ),
              )}
              {input.boxesPacked > 12 && <li>…</li>}
            </ul>
          </details>
        )}
        </>
        )}
        <div className="mt-4">
          <PhotoInput
            value={input.packPhoto ?? vo.packPhoto}
            onChange={(photo) => setInput((s) => ({ ...s, packPhoto: photo }))}
            label="Photo of the packed boxes (optional)"
          />
          <p className="mt-1 text-xs text-mist">The driver and {propertyName} see it with the order.</p>
        </div>
      </Card>

      {tried && (errors.length > 0 || serverError) && (
        <div className="mt-3 rounded-xl bg-coral-soft px-3 py-2 text-sm text-coral">
          {[...errors, ...(serverError ? [serverError] : [])].map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-10 bg-gradient-to-t from-sea via-sea/95 to-transparent px-5 pt-5 pb-3">
        <div className="mx-auto max-w-md">
          <Button
            full
            onClick={confirm}
            disabled={saving}
            className="h-14 text-base"
          >
            {saving
              ? "Saving…"
              : approving
                ? `Approve and send to ${propertyName}`
                : draft && !mine
                  ? `Send my changes to ${draft.by} to approve`
                  : mine
                    ? "Update my confirmation"
                    : n
                    ? `Confirm order with ${n} change${n === 1 ? "" : "s"}`
                    : "Confirm order"}
          </Button>
          <p className="mt-1 text-center text-xs text-mist">
            {twoStep && !approving
              ? `A second person at ${vendor.name} approves it before ${propertyName} sees it.`
              : `${propertyName} sees every change at once and answers by ${friendlyTime(plannerSettings.changesAnswerBy)}.`}
          </p>
        </div>
      </div>
    </>
  );
}

function LineRow({
  line,
  product,
  conf,
  ticked,
  onTick,
  isOpen,
  onToggle,
  onChange,
  swapChoices,
  canSetPrices = true,
}: {
  canSetPrices?: boolean;
  line: OrderLine;
  product?: Product;
  conf: LineConfirmation;
  ticked: boolean;
  onTick: () => void;
  isOpen: boolean;
  onToggle: () => void;
  onChange: (c: LineConfirmation) => void;
  swapChoices: Product[];
}) {
  const change = line.change;
  const kind = change?.kind;
  const [swapQuery, setSwapQuery] = useState("");
  const setChange = (c: LineChange | null, qty = conf.qtyConfirmed) =>
    onChange({ qtyConfirmed: qty, change: c });
  const reason = conf.change?.reason ?? "";
  const withReason = <T extends LineChange>(c: T): T => ({
    ...c,
    reason: reason || undefined,
  });

  return (
    <li className="py-3.5">
      <div className="flex items-center gap-3">
        <button
          onClick={onTick}
          aria-label={ticked ? "Untick" : "Tick as packed"}
          aria-pressed={ticked}
          className={cx(
            "grid h-11 w-11 shrink-0 place-items-center rounded-full",
            ticked ? "text-white" : "text-transparent",
          )}
        >
          <span
            className={cx(
              "grid h-7 w-7 place-items-center rounded-full",
              ticked
                ? "bg-palm"
                : "bg-white shadow-[inset_0_0_0_2px_var(--color-line)]",
            )}
          >
            <svg
              width={16}
              height={16}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
        </button>
        {product && (
          <ProductIcon
            category={product.category}
            name={product.name}
            size={42}
            product={product}
          />
        )}
        <div className="min-w-0 flex-1">
          <p
            className={cx(
              "leading-snug font-semibold",
              (kind === "out" || kind === "swap") && "text-mist line-through",
              ticked && "text-mist line-through",
            )}
          >
            {line.name}
          </p>
          <p className="text-[13.5px] text-mist">
            {qtyUnit(line.qtyOrdered, line.unit)} ordered, {line.pack}
          </p>
        </div>
      </div>

      {/* The change in words on its own full-width row, then the controls (no squeezed text beside the stepper). */}
      <p
        className={cx(
          "mt-2 pl-[56px] text-[14px]",
          change ? "font-semibold text-mango-ink" : "text-mist",
        )}
      >
        {product?.catchWeight && conf.qtyConfirmed > maxWeight(line)
          ? "Weight over the limit: fix it below" // never the capped figure while the field says otherwise
          : (describeChange(line) ?? weighedNote(line) ?? "As ordered")}
      </p>
      <div className="mt-1 flex items-center justify-end gap-2 pl-[56px]">
        {kind === "out" || kind === "swap" ? (
          <Pill tone="coral">{kind === "out" ? "Out" : "Swap"}</Pill>
        ) : product?.catchWeight ? (
          <label className="flex flex-col items-end text-[12.5px] text-mist">
            Actual weight
            <span className="flex items-center gap-1">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                max={maxWeight(line)}
                value={conf.qtyConfirmed}
                onChange={(e) => onChange({ qtyConfirmed: Number(e.target.value), change: conf.change?.kind === "price" ? conf.change : null })}
                aria-label={`Actual weight of ${line.name}`}
                className="h-11 w-20 rounded-lg bg-sea px-2 text-right text-[16px] text-ink"
              />
              <span className="text-ink">{line.unit}</span>
            </span>
          </label>
        ) : (
          <Stepper
            zeroAsAdd={false}
            value={conf.qtyConfirmed}
            max={line.qtyOrdered}
            onChange={(q) =>
              onChange({
                qtyConfirmed: q,
                change:
                  conf.change?.kind === "price"
                    ? conf.change
                    : q < line.qtyOrdered
                      ? { kind: "short", reason: conf.change?.reason }
                      : null,
              })
            }
          />
        )}
        <button
          onClick={onToggle}
          className="min-h-11 px-2 text-[14px] font-semibold text-palm underline underline-offset-[3px]"
        >
          {isOpen ? "Done" : "Change"}
        </button>
      </div>

      {isOpen && (
        <div className="mt-2 ml-[56px] space-y-3 rounded-2xl bg-sea p-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["out", "Out of stock"],
                ["swap", "Offer a swap"],
                ["price", "Price changed?"],
              ] as [ChangeKind, string][]
            )
              .filter(([k]) => canSetPrices || k !== "price")
              .map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => {
                    if (k === "out") setChange(withReason({ kind: "out" }), 0);
                    if (k === "swap" && swapChoices.length) {
                      // Start with no product picked: the vendor chooses what they're offering.
                      setChange(
                        withReason({
                          kind: "swap",
                          productId: "",
                          name: "",
                          pack: "",
                          unit: line.unit,
                          qty: line.qtyOrdered,
                          price: 0,
                        }),
                        0,
                      );
                    }
                    if (k === "price")
                      setChange(
                        withReason({ kind: "price", newPrice: line.price }),
                        conf.qtyConfirmed || line.qtyOrdered,
                      );
                  }}
                  className={cx(
                    "min-h-11 rounded-full px-3 text-sm font-semibold",
                    kind === k ? "bg-ink text-white" : "bg-white",
                  )}
                >
                  {label}
                </button>
              ))}
            {change && (
              <button
                onClick={() => setChange(null, line.qtyOrdered)}
                className="min-h-11 px-2 text-sm font-semibold text-coral"
              >
                Undo
              </button>
            )}
          </div>

          {conf.change?.kind === "out" && (
            <label className="block text-sm">
              Back on (optional)
              <input
                type="date"
                value={conf.change.backOn ?? ""}
                onChange={(e) =>
                  setChange(
                    {
                      ...(conf.change as Extract<LineChange, { kind: "out" }>),
                      backOn: e.target.value || undefined,
                    },
                    0,
                  )
                }
                className="mt-1 h-11 w-full rounded-lg bg-white px-3"
              />
            </label>
          )}

          {conf.change?.kind === "swap" &&
            (() => {
              const sw = conf.change;
              // Long ranges (Gourmet Foods has ~3,200 products): search first, the same type of product first.
              const words = swapQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
              const shown = swapChoices
                .filter((p) => p.id === sw.productId || words.every((w) => `${p.name} ${p.pack}`.toLowerCase().includes(w)))
                .sort((a, b) => Number(b.category === product?.category) - Number(a.category === product?.category) || a.name.localeCompare(b.name))
                .slice(0, 200);
              return (
                <div className="space-y-2 text-sm">
                  {swapChoices.length > 12 && (
                    <input
                      value={swapQuery}
                      onChange={(e) => setSwapQuery(e.target.value)}
                      placeholder="Find the product to offer"
                      aria-label="Find the product to offer"
                      className="h-11 w-full rounded-lg bg-white px-3 text-[16px]"
                    />
                  )}
                  <select
                    value={sw.productId}
                    onChange={(e) => {
                      const p = swapChoices.find(
                        (x) => x.id === e.target.value,
                      )!;
                      setChange(
                        {
                          ...sw,
                          productId: p.id,
                          name: p.name,
                          pack: p.pack,
                          unit: p.unit,
                          price: p.price,
                        },
                        0,
                      );
                    }}
                    className="h-11 w-full rounded-lg bg-white px-2"
                  >
                    <option value="" disabled>
                      Pick the product you&rsquo;re offering
                    </option>
                    {shown.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.pack} · {usd(p.price)}/{p.unit}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between">
                    <span>How many</span>
                    <Stepper
                      zeroAsAdd={false}
                      value={sw.qty}
                      unit={sw.unit}
                      onChange={(q) => setChange({ ...sw, qty: q }, 0)}
                    />
                  </div>
                  {canSetPrices ? (
                    <label className="flex items-center justify-between gap-2">
                      Your price per {sw.unit}
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        value={sw.price}
                        onChange={(e) =>
                          setChange({ ...sw, price: Number(e.target.value) }, 0)
                        }
                        className="h-11 w-28 rounded-lg bg-white px-2 text-right"
                      />
                    </label>
                  ) : (
                    <p className="text-sm text-mist">
                      Catalog price {usd(sw.price)}/{sw.unit}. Only your office
                      can change prices.
                    </p>
                  )}
                </div>
              );
            })()}

          {conf.change?.kind === "price" &&
            (() => {
              const pc = conf.change;
              return (
                <label className="flex items-center justify-between gap-2 text-sm">
                  New price per {line.unit} (was {usd(line.price)})
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={pc.newPrice}
                    onChange={(e) =>
                      setChange({ ...pc, newPrice: Number(e.target.value) })
                    }
                    className="h-11 w-28 rounded-lg bg-white px-2 text-right"
                  />
                </label>
              );
            })()}

          {conf.change && (
            <input
              value={reason}
              onChange={(e) =>
                onChange({
                  ...conf,
                  change: {
                    ...conf.change!,
                    reason: e.target.value || undefined,
                  },
                })
              }
              placeholder="Reason (optional), e.g. boat didn't come in"
              className="h-11 w-full rounded-lg bg-white px-3 text-sm"
            />
          )}
        </div>
      )}
    </li>
  );
}
