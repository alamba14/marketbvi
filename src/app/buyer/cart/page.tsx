"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ProductIcon } from "@/components/ProductIcon";
import { Button, ButtonLink, Card, Empty, Pill, Row, Screen, Stepper, Title, cx } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { countdown, dayChip, formatDay, friendlyTime, eveningBefore } from "@/domain/dates";
import { usd } from "@/domain/money";
import { deliveryDayOptions, minimumShortfalls, orderCutoff, planOrder, routeLabel } from "@/domain/planner";
import { feeSettings, plannerSettings } from "@/domain/settings";
import type { PlannedShipment } from "@/domain/types";
import { useCart, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

const dropLabel: Record<PlannedShipment["dropPoint"], string> = {
  speedys_road_town: "Speedy's Road Town",
  trellis_bay_barge: "Trellis Bay barge dock",
};

export default function CartPage() {
  const router = useRouter();
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);
  const { data: products = [] } = useRepo((r) => r.listProducts(propertyId), [propertyId]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const cart = useCart((s) => s.carts[propertyId]);
  const { setQty, setDay, setNote, clear } = useCart();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const days = useMemo(() => deliveryDayOptions(now), [now]);
  const day = cart?.deliveryDate && days.includes(cart.deliveryDate) ? cart.deliveryDate : days[0];
  useEffect(() => {
    if (cart && cart.deliveryDate !== day) setDay(propertyId, day);
  }, [cart, day, propertyId, setDay]);

  const lines = useMemo(() => cart?.lines ?? [], [cart?.lines]);
  const plan = useMemo(
    () => (property && products.length ? planOrder({ property, vendors, products, lines, requestedDate: day }) : null),
    [property, vendors, products, lines, day],
  );

  if (!lines.length) {
    return (
      <Screen>
        <Title kicker={property?.name}>Your order</Title>
        <Empty title="Nothing here yet">
          <p className="mb-4">Add products from any vendor — they all go in this one order.</p>
          <ButtonLink href="/buyer/shop">Go to Shop</ButtonLink>
        </Empty>
      </Screen>
    );
  }
  if (!plan || !property) return null;

  const productById = new Map(products.map((p) => [p.id, p]));
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const active = plan.shipments.filter((s) => !s.excluded);
  const excluded = plan.shipments.filter((s) => s.excluded);
  const arrivalKeys = new Set(active.map((s) => `${s.deliveryDate}|${s.arrivesAt}|${s.eta}`));
  const totals = plan.charges.reduce(
    (t, d) => ({
      goods: t.goods + d.charges.goods,
      service: t.service + d.charges.serviceCharge,
      gunCreek: t.gunCreek + d.charges.gunCreek,
      freight: t.freight + d.charges.freight,
      cardFee: t.cardFee + d.charges.cardFee,
      total: t.total + d.charges.total,
    }),
    { goods: 0, service: 0, gunCreek: 0, freight: 0, cardFee: 0, total: 0 },
  );
  const serviceRates = [...new Set(plan.charges.map((d) => Math.round(d.charges.serviceRate * 100)))];
  const cutoff = orderCutoff(day);
  const shortfalls = minimumShortfalls(plan.shipments, vendors);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const { order } = await getRepo().placeOrder({ ...cart!, deliveryDate: day }, session.userName);
      clear(propertyId);
      router.push(`/buyer/orders/${order.id}?sent=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setSending(false);
    }
  }

  return (
    <Screen>
      <Title kicker={property.name}>Your order</Title>

      {/* 1. The only choice the buyer makes: the day */}
      <Card>
        <h2 className="text-lg font-bold">When do you need it?</h2>
        <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {days.map((d) => {
            const c = dayChip(d);
            return (
              <button
                key={d}
                onClick={() => setDay(propertyId, d)}
                className={cx("flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl border", d === day ? "border-palm bg-palm text-white" : "border-line bg-white")}
              >
                <span className="text-xs font-semibold opacity-80">{c.top}</span>
                <span className="font-display text-lg font-bold">{c.bottom}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-ink/65">
          Order by {friendlyTime(plannerSettings.orderCutoff)} {formatDay(eveningBefore(day))} ·{" "}
          <span className="font-semibold text-ink">{countdown(cutoff, now)}</span>
        </p>

        <div className="mt-4 rounded-xl bg-sea p-3">
          {arrivalKeys.size === 1 && active[0] ? (
            <p className="font-display text-xl leading-snug font-bold">
              Arrives {formatDay(active[0].deliveryDate)} at {active[0].arrivesAt}, around {friendlyTime(active[0].eta)}
            </p>
          ) : (
            <>
              <p className="font-display text-xl font-bold">Arrives in {arrivalKeys.size} deliveries</p>
              <ul className="mt-1 text-[15px]">
                {[...arrivalKeys].map((k) => {
                  const [d, at, eta] = k.split("|");
                  return (
                    <li key={k}>
                      {formatDay(d)} · {at}, around {friendlyTime(eta)}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <p className="mt-1 text-sm text-ink/60">We plan the boats. Vendors confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} the night before.</p>
        </div>
      </Card>

      {[...active, ...excluded].some((s) => s.note) && (
        <div className="mt-3 space-y-2">
          {active.filter((s) => s.note).map((s) => (
            <p key={s.vendorId} className="rounded-xl border border-mango/40 bg-mango/10 px-3 py-2 text-sm">{s.note}</p>
          ))}
          {excluded.map((s) => (
            <p key={s.vendorId} className="rounded-xl border border-coral/30 bg-coral/5 px-3 py-2 text-sm text-coral">{s.note}</p>
          ))}
        </div>
      )}

      {/* 2. Lines by vendor */}
      {plan.shipments.map((s) => {
        const vendor = vendorById.get(s.vendorId)!;
        const vLines = lines.filter((l) => productById.get(l.productId)?.vendorId === s.vendorId);
        const belowMin = shortfalls.find((m) => m.vendorId === s.vendorId);
        return (
          <Card key={s.vendorId} className={cx("mt-4", s.excluded && "opacity-60")}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">{vendor.name}</h2>
                {!s.excluded && (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Pill tone="palm">{routeLabel[s.route]}</Pill>
                    {s.deliveryDate !== day && <Pill tone="mango">{formatDay(s.deliveryDate)}</Pill>}
                  </div>
                )}
              </div>
              <p className="font-semibold tabular-nums">{usd(s.goods)}</p>
            </div>
            {belowMin && (
              <p className="mt-2 rounded-lg border border-coral/30 bg-coral/5 px-3 py-2 text-sm text-coral">
                {vendor.name}&rsquo;s minimum is {usd(belowMin.minimum)}. Add {usd(belowMin.missing)} more, or remove these lines, to send your order.
              </p>
            )}
            <ul className="mt-2 divide-y divide-line">
              {vLines.map((l) => {
                const p = productById.get(l.productId)!;
                return (
                  <li key={l.productId} className="flex items-center gap-3 py-2.5">
                    <ProductIcon category={p.category} size={38} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{p.name}</p>
                      <p className="text-sm text-ink/60 tabular-nums">
                        {p.pack} · {usd(p.price)}/{p.unit}
                        {p.catchWeight && " · est."}
                      </p>
                    </div>
                    <Stepper value={l.qty} unit={p.unit} onChange={(n) => setQty(propertyId, p.id, n)} />
                  </li>
                );
              })}
            </ul>
            {!s.excluded && (
              <input
                value={cart?.notes[s.vendorId] ?? ""}
                onChange={(e) => setNote(propertyId, s.vendorId, e.target.value)}
                placeholder={`Note for ${vendor.name} (optional)`}
                className="mt-2 h-11 w-full rounded-lg border border-line bg-sea/40 px-3 text-[15px] outline-none focus:border-palm"
              />
            )}
          </Card>
        );
      })}

      {/* 3. The plan, collapsed */}
      <details className="mt-4 rounded-2xl border border-line bg-white p-4">
        <summary className="cursor-pointer font-semibold">How it gets to you</summary>
        <ol className="mt-3 space-y-3 text-[15px]">
          {active.map((s) => (
            <li key={s.vendorId}>
              <p className="font-semibold">{vendorById.get(s.vendorId)?.name}</p>
              <p className="text-ink/70">
                Drops at {dropLabel[s.dropPoint]} by {s.dropBy}
                {s.sailing ? ` → ${s.sailing} Speedy's sailing` : " → barge"} → {s.arrivesAt} around {friendlyTime(s.eta)} · about {s.estBoxes} box{s.estBoxes === 1 ? "" : "es"}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-ink/55">Box counts are estimates until each vendor packs. Every box is counted again at every hand-over.</p>
      </details>

      {/* 4. Money, clearly split */}
      <Card className="mt-4">
        <Row label="Goods (paid to vendors by bank at month end)" value={usd(totals.goods)} />
        <div className="my-2 border-t border-line" />
        <p className="mb-1 text-sm font-semibold text-ink/60">MarketBVI, charged to your card when vendors confirm</p>
        <Row label={`Service charge ${serviceRates.join(" / ")}%`} value={usd(totals.service)} />
        {totals.gunCreek > 0 && <Row label="Gun Creek hand-over" value={usd(totals.gunCreek)} />}
        {totals.freight > 0 && <Row label="Speedy's freight" value={usd(totals.freight)} />}
        <Row label={`Card fee ${(feeSettings.cardFeeRate * 100).toFixed(1)}%`} value={usd(totals.cardFee)} />
        <Row strong label="To your card (estimate)" value={usd(totals.total)} />
        <p className="mt-1 text-xs text-ink/55">Final amount uses the vendors&rsquo; confirmed boxes and quantities. Vendors pay no commission.</p>
      </Card>

      {error && <p className="mt-3 text-center font-semibold text-coral">{error}</p>}

      <div className="fixed inset-x-0 bottom-16 z-10 bg-gradient-to-t from-sea via-sea to-transparent px-4 pt-4 pb-3">
        <div className="mx-auto max-w-md">
          {shortfalls.length > 0 && (
            <p className="mx-auto mb-2 w-fit rounded-full bg-white px-3 py-1 text-center text-sm font-semibold text-coral shadow-sm">
              {shortfalls.length === 1 ? `${shortfalls[0].vendorName} is below its minimum` : `${shortfalls.length} vendors are below their minimum`}
            </p>
          )}
          <Button full onClick={send} disabled={sending || active.length === 0 || shortfalls.length > 0} className="h-14 text-base">
            {sending ? "Sending…" : `Send order to ${active.length} vendor${active.length === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>
    </Screen>
  );
}
