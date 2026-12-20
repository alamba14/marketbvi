"use client";
// One card per vendor on an order, with every vendor change and its answer.
// Used by the chef (order detail) and by the order desk answering with the chef.
import { useState } from "react";
import { getRepo, type Actor, type AnswerTarget } from "@/data/repo";
import {
  answerDeadline,
  choicesFor,
  dayChoices,
  describeAnswer,
  describeDayAnswer,
  elsewhereMinimumShortfall,
  elsewhereOptions,
  finalGoods,
  lineToSend,
  missingQty,
  pendingCount,
  sameDayVendorOrder, ruleName} from "@/domain/answers";
import { possessive, qtyUnit } from "@/domain/words";
import { contactSettings, plannerSettings } from "@/domain/settings";
import { describeChange, weighed } from "@/domain/confirm";
import { formatDay, friendlyTime } from "@/domain/dates";
import { usd } from "@/domain/money";
import { routeLabel } from "@/domain/planner";
import type {
  OrderLine,
  Product,
  Property,
  Vendor,
  VendorOrder,
} from "@/domain/types";
import { creditTotal, readyToCheckIn, reasonLabel } from "@/domain/delivery";
import Link from "next/link";
import { BoxChain } from "./BoxChain";
import { Photo } from "./Photo";
import { Icon } from "./Icon";
import { poNumber } from "@/domain/po";
import { vendorStatusLabel } from "./status";
import { ProductIcon } from "./ProductIcon";
import { Card, Pill, Row, Stepper, cx } from "./ui";

interface Props {
  vendorOrders: VendorOrder[];
  vendors: Vendor[];
  products: Product[];
  property: Property;
  actor: Actor;
  now: Date;
  /** Buyer only: where the "Check in" button goes. */
  checkInHref?: (vo: VendorOrder) => string;
  /** False for roles that can't answer changes (receiving, accounts): they see what's waiting, no buttons. */
  canAnswerChanges?: boolean;
}

export function OrderVendorCards({
  vendorOrders,
  vendors,
  products,
  property,
  actor,
  now,
  checkInHref,
  canAnswerChanges = true,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const vendorName = (id: string) =>
    vendors.find((v) => v.id === id)?.name ?? id;

  async function answer(vo: VendorOrder, target: AnswerTarget) {
    setBusy(true);
    setError(null);
    try {
      await getRepo().answerChange(property.id, vo.id, target, actor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const sorted = [...vendorOrders].sort(
    (a, b) => Number(a.status === "removed") - Number(b.status === "removed"),
  );

  return (
    <>
      {error && (
        <p className="mt-3 rounded-xl bg-coral-soft px-3 py-2.5 text-sm font-semibold text-coral">
          {error}
        </p>
      )}
      {sorted.map((vo) => {
        const st = vendorStatusLabel[vo.status];
        const removed = vo.status === "removed";
        const open = now < answerDeadline(vo);
        return (
          <Card key={vo.id} className={cx("mt-2.5", removed && "opacity-55")}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[19px] font-bold">
                  {vendorName(vo.vendorId)}
                </h2>
                <p className="text-[13.5px] text-mist">
                  {routeLabel[vo.shipment.route]},{" "}
                  {formatDay(vo.shipment.deliveryDate)}
                </p>
              </div>
              <Pill tone={st.tone}>{st.buyer}</Pill>
            </div>
            {!removed && (
              <Link
                href={`/buyer/orders/${vo.orderId}/po/${vo.id}`}
                className="mt-2 flex min-h-11 items-center justify-between rounded-xl bg-sea px-3 text-[14px]"
              >
                <span>
                  PO <b className="font-semibold">{poNumber(vo)}</b>
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-palm">
                  Purchase order <Icon name="chev" size={16} />
                </span>
              </Link>
            )}

            <ul className="mt-2 text-[15px]">
              {vo.lines.map((l) => (
                <LineView
                  key={l.id}
                  line={l}
                  vo={vo}
                  property={property}
                  vendors={vendors}
                  products={products}
                  canAnswer={!removed && !busy}
                  viewOnly={!canAnswerChanges}
                  late={!open}
                  onAnswer={(t) => answer(vo, t)}
                  allVendorOrders={vendorOrders}
                  addedForName={
                    l.addedFor
                      ? vendorOrders
                          .flatMap((v) => v.lines)
                          .find((x) => x.id === l.addedFor)?.name
                      : undefined
                  }
                />
              ))}
            </ul>

            {vo.newDayOffer && (
              <div className="mt-2 rounded-2xl bg-mango-soft p-3">
                <p className="text-sm font-semibold text-coral">
                  Can&rsquo;t make{" "}
                  {formatDay(vo.newDayAnswer?.from ?? vo.shipment.deliveryDate)}{" "}
                  — offers {formatDay(vo.newDayOffer)}
                </p>
                {vo.newDayAnswer ? (
                  <p className="mt-1 text-sm font-semibold text-palm">
                    ✓ {describeDayAnswer(vo)}
                  </p>
                ) : !canAnswerChanges ? (
                  <p className="mt-1 text-sm text-mist">
                    Waiting for someone who orders to answer.
                  </p>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {dayChoices.map((c) => (
                      <button
                        key={c.choice}
                        disabled={busy}
                        onClick={() =>
                          answer(vo, { day: true, choice: c.choice })
                        }
                        className={answerBtn(c.choice === "accept")}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!removed && vo.boxesPacked !== null && <BoxChain vo={vo} />}
            {checkInHref && readyToCheckIn(vo) && (
              <Link
                href={checkInHref(vo)}
                className="mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-palm font-semibold text-white"
              >
                Check in {vendorName(vo.vendorId)}
              </Link>
            )}
            {vo.checkIn && (
              <p className="mt-2 text-sm font-semibold text-palm">
                ✓ Checked in by {vo.checkIn.signedBy} · {vo.checkIn.boxes} box
                {vo.checkIn.boxes === 1 ? "" : "es"}
                {vo.checkIn.tempF !== undefined && ` · ${vo.checkIn.tempF}°F`}
              </p>
            )}
            {vo.credits.length > 0 && (
              <ul className="mt-1 text-sm">
                {vo.credits.map((c) => (
                  <li
                    key={c.id}
                    className={
                      c.status === "disputed"
                        ? "text-coral"
                        : c.status === "approved"
                          ? "text-palm"
                          : "text-mist"
                    }
                  >
                    Credit {usd(c.amount)} · {reasonLabel[c.reason]} {c.qty} ×{" "}
                    {vo.lines.find((l) => l.id === c.lineId)?.name} —{" "}
                    {c.status === "requested"
                      ? "waiting for the vendor (48 h)"
                      : c.status === "approved"
                        ? "approved"
                        : `disputed: ${c.disputeReason}`}
                  </li>
                ))}
              </ul>
            )}
            {!removed && (
              <div className="mt-1 flex justify-between border-t border-line pt-3 font-semibold">
                <span>
                  {vo.status === "sent" ? "Goods" : pendingCount(vo) > 0 ? "Goods if you accept every change" : "Goods to be sent"}
                </span>
                <span className="tabular">{usd(finalGoods(vo))}</span>
              </div>
            )}
            {creditTotal(vo, "approved") > 0 && (
              <Row
                label="Approved credits"
                value={`− ${usd(creditTotal(vo, "approved"))}`}
              />
            )}
            {vo.boxesPacked !== null && !removed && (
              <p className="text-[13.5px] text-mist">
                {vo.boxesPacked} box{vo.boxesPacked === 1 ? "" : "es"} packed
              </p>
            )}
            {vo.packPhoto && vo.confirmedAt && !removed && (
              <Photo value={vo.packPhoto} alt={`${vendorName(vo.vendorId)}: the packed boxes`} className="mt-2 h-32 w-full rounded-xl object-cover" />
            )}
            {vo.vendorNote && (
              <p className="mt-2 rounded-xl bg-sea px-3 py-2.5 text-[14px]">
                {vendorName(vo.vendorId)}: {vo.vendorNote}
              </p>
            )}
          </Card>
        );
      })}
    </>
  );
}

const answerBtn = (primary: boolean) =>
  cx(
    "min-h-11 rounded-xl px-3 text-[14.5px] font-semibold disabled:opacity-35",
    primary
      ? "bg-palm-soft text-palm"
      : "bg-transparent text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]",
  );

function LineView({
  line,
  vo,
  property,
  vendors,
  products,
  canAnswer,
  viewOnly,
  late,
  onAnswer,
  addedForName,
  allVendorOrders,
}: {
  line: OrderLine;
  vo: VendorOrder;
  property: Property;
  vendors: Vendor[];
  products: Product[];
  canAnswer: boolean;
  viewOnly?: boolean;
  late: boolean;
  onAnswer: (t: AnswerTarget) => void;
  addedForName?: string;
  allVendorOrders: VendorOrder[];
}) {
  const [finding, setFinding] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const send = lineToSend(line);
  const struck = line.change && send.qty === 0;
  const change = line.change;
  const w = weighed(line);

  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <ProductIcon
          category={
            products.find((p) => p.id === line.productId)?.category ?? "dry"
          }
          name={line.name}
          product={products.find((p) => p.id === line.productId)}
          size={38}
        />
        <span
          className={cx("min-w-0 flex-1", struck && "text-mist line-through")}
        >
          <b className="block leading-snug font-semibold">{line.name}</b>
          <span className="text-[13.5px] text-mist">
            {qtyUnit(line.qtyOrdered, line.unit)}, {line.pack}
            {addedForName && `, instead of ${addedForName}`}
          </span>
          {w && (
            <span className="block text-[13.5px] font-semibold text-palm">
              Weighed {qtyUnit(w.qty, line.unit)}: {usd(w.amount)}
            </span>
          )}
        </span>
        <span className="tabular text-right text-mist">
          {w ? (
            <>
              <s className="block text-[13px]">{usd(line.price * line.qtyOrdered)}</s>
              <b className="text-ink">{usd(w.amount)}</b>
            </>
          ) : change?.kind === "price" && line.answer && send.qty > 0 ? (
            // A new price the kitchen accepted: show what it costs now, not what was ordered.
            <>
              <s className="block text-[13px]">{usd(line.price * line.qtyOrdered)}</s>
              <b className="text-ink">{usd(send.price * send.qty)}</b>
            </>
          ) : (
            usd(line.price * line.qtyOrdered)
          )}
        </span>
      </div>

      {change && (
        <div className="mt-2 ml-[50px]">
          <p className="text-[14px] font-semibold text-mango-ink">
            {describeChange(line)}
          </p>
          {line.answer ? (
            <p className="mt-0.5 text-[14px] font-semibold text-palm">
              ✓ {describeAnswer(line)}
            </p>
          ) : viewOnly ? (
            <p className="mt-0.5 text-[14px] text-mist">
              Waiting for someone who orders to answer.
            </p>
          ) : (
            <>
              <div className={choicesFor(change).length > 1 ? "mt-2 grid grid-cols-2 gap-2" : "mt-2 grid gap-2"}>
                {choicesFor(change).map((c, i) => (
                  <button
                    key={c.choice}
                    disabled={!canAnswer}
                    onClick={() =>
                      c.choice === "find_elsewhere"
                        ? setFinding(!finding)
                        : onAnswer({
                            lineId: line.id,
                            choice: c.choice as
                              "fine" | "accept" | "decline" | "dont_send",
                          })
                    }
                    className={
                      answerBtn(i === 0 && c.choice !== "find_elsewhere") +
                      (c.choice === "find_elsewhere" && finding
                        ? " ring-2 ring-palm"
                        : "")
                    }
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {late && (
                <p className="mt-1 text-xs text-coral">
                  Past {friendlyTime(plannerSettings.changesAnswerBy)} — the {ruleName()} will answer this.
                </p>
              )}
              {finding && (
                <FindElsewhere
                  line={line}
                  vo={vo}
                  property={property}
                  vendors={vendors}
                  products={products}
                  qty={qty}
                  setQty={setQty}
                  disabled={!canAnswer}
                  allVendorOrders={allVendorOrders}
                  onAdd={(productId, q) =>
                    onAnswer({
                      lineId: line.id,
                      choice: "find_elsewhere",
                      productId,
                      qty: q,
                    })
                  }
                />
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}

function FindElsewhere({
  line,
  vo,
  property,
  vendors,
  products,
  qty,
  setQty,
  disabled,
  onAdd,
  allVendorOrders,
}: {
  line: OrderLine;
  vo: VendorOrder;
  property: Property;
  vendors: Vendor[];
  products: Product[];
  qty: Record<string, number>;
  setQty: (f: (q: Record<string, number>) => Record<string, number>) => void;
  disabled: boolean;
  onAdd: (productId: string, qty: number) => void;
  allVendorOrders: VendorOrder[];
}) {
  const options = elsewhereOptions(line, vo, property, vendors, products);
  if (!options.length) {
    return (
      <p className="mt-2 rounded-lg bg-sea px-3 py-2 text-sm">
        Nothing similar can arrive on {formatDay(vo.shipment.deliveryDate)}. Tap
        &ldquo;That&rsquo;s fine&rdquo;, or ask the order desk
        {contactSettings.orderDeskPhone ? (
          <>
            {": "}
            <a className="font-semibold text-palm underline" href={`tel:${contactSettings.orderDeskPhone}`}>call</a> or{" "}
            <a className="font-semibold text-palm underline" href={`https://wa.me/${contactSettings.orderDeskPhone.replace(/\D/g, "")}`}>WhatsApp</a>
          </>
        ) : null}
        .
      </p>
    );
  }
  return (
    <div className="mt-2 rounded-2xl bg-sea p-3">
      <p className="text-sm font-semibold">
        {missingQty(line)} {line.unit} missing — same day, same boat:
      </p>
      <ul className="mt-1 divide-y divide-line">
        {options.map((o) => {
          const q = qty[o.product.id] ?? o.qty;
          const existing = sameDayVendorOrder(
            allVendorOrders,
            vo.orderId,
            o.vendor.id,
            vo.shipment.deliveryDate,
          );
          const short = elsewhereMinimumShortfall(
            o.vendor,
            o.product,
            q,
            existing,
          );
          return (
            <li key={o.product.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{o.product.name}</p>
                <p className="text-mist">
                  {o.vendor.name} · {o.product.pack} · {usd(o.product.price)}/
                  {o.product.unit}
                </p>
                {!o.sameUnit && (
                  <p className="text-xs text-mango-ink">
                    Sold per {o.product.unit} — set how many
                  </p>
                )}
                {existing && (
                  <p className="text-xs text-mist">
                    Joins your {o.vendor.name} order
                  </p>
                )}
                {short > 0 && (
                  <p className="text-xs font-semibold text-coral">
                    {possessive(o.vendor.name)} minimum is{" "}
                    {usd(o.vendor.minimumOrder)} — add {usd(short)} more
                  </p>
                )}
              </div>
              <Stepper
                zeroAsAdd={false}
                value={q}
                unit={o.product.unit}
                onChange={(n) =>
                  setQty((s) => ({ ...s, [o.product.id]: Math.max(1, n) }))
                }
              />
              <button
                disabled={disabled || short > 0}
                onClick={() => onAdd(o.product.id, q)}
                className="min-h-11 rounded-xl bg-palm px-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                Add
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
