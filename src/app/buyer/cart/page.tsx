"use client";
import { serviceInfo } from "@/components/labels";
import { holdText } from "@/domain/setup";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { IslandMap, type MapLeg } from "@/components/IslandMap";
import { ProductIcon } from "@/components/ProductIcon";
import {
  Button,
  ButtonLink,
  Chevron,
  Row,
  Screen,
  SectionLabel,
  Stepper,
  Title,
  cx,
  InfoLabel,
} from "@/components/ui";
import { getRepo } from "@/data/repo";
import {
  countdown,
  dayChip,
  dayWord,
  formatDay,
  friendlyTime,
  orderDay,
} from "@/domain/dates";
import { usd } from "@/domain/money";
import {
  deliveryDayOptions,
  minimumShortfalls,
  orderCutoff,
  planOrder,
  routeLabel,
  lastCallFor,
  earliestDeliveryDate,
} from "@/domain/planner";
import { feeSettings, paySettings, plannerSettings } from "@/domain/settings";
import { useCart, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import type { VendorOrder } from "@/domain/types";

const lowerRel = (w: string) =>
  w === "Today" || w === "Tomorrow" ? w.toLowerCase() : `on ${w}`;

const NONE: VendorOrder[] = [];

export default function CartPage() {
  const byTransfer = paySettings.collectBy === "bank_transfer"; // trial: no card charges (founder 11/12)
  const router = useRouter();
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data: property } = useRepo(
    (r) => r.getProperty(propertyId),
    [propertyId],
  );
  const { data: products = [] } = useRepo(
    (r) => r.listProducts(propertyId),
    [propertyId],
  );
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  // This kitchen's orders already placed for the coming days: a Gun Creek trip they're on is shared (one fee).
  const { data: earlier = NONE } = useRepo(
    async (r) => {
      const full = (await r.listOrdersFull(propertyId)).filter((f) => f.order.status !== "checked_in" && f.order.status !== "closed");
      return full.flatMap((f) => f.vendorOrders);
    },
    [propertyId],
  );
  const cart = useCart((s) => s.carts[propertyId]);
  const { setQty, setDay, setNote, clear } = useCart();
  const [poTyped, setPoTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const days = useMemo(() => deliveryDayOptions(now), [now]);
  // The day the buyer picked stays picked. If its orders close (10 am, or 2 pm for late additions) while the cart is
  // open, say so and block Send until they pick another day — never switch days silently.
  const picked = cart?.deliveryDate ?? null;
  const closedDay = picked && !days.includes(picked) ? picked : null;
  const standardDay = earliestDeliveryDate(now);
  const day = picked && !closedDay ? picked : (closedDay ?? standardDay);
  useEffect(() => {
    if (cart && !cart.deliveryDate) setDay(propertyId, standardDay);
  }, [cart, standardDay, propertyId, setDay]);

  // A product the vendor removed since it went in the cart: taken out, and said so once.
  const known = useMemo(() => new Set(products.map((p) => p.id)), [products]);
  const lines = useMemo(() => (cart?.lines ?? []).filter((l) => !products.length || known.has(l.productId)), [cart?.lines, known, products.length]);
  const [goneCount, setGoneCount] = useState(0);
  useEffect(() => {
    if (!products.length || !cart) return;
    const gone = cart.lines.filter((l) => !known.has(l.productId));
    if (!gone.length) return;
    gone.forEach((l) => setQty(propertyId, l.productId, 0));
    setGoneCount((n) => n + gone.length);
  }, [cart, known, products.length, propertyId, setQty]);
  const plan = useMemo(
    () =>
      property && products.length
        ? planOrder({ property, vendors, products, lines, requestedDate: day, earlier, now })
        : null,
    [property, vendors, products, lines, day, earlier, now],
  );

  const sharesTrip = !!plan?.shipments.some(
    (s) =>
      !s.excluded &&
      s.route === "speedys_gun_creek" &&
      earlier.some((v) => v.status !== "removed" && v.shipment.route === "speedys_gun_creek" && v.shipment.deliveryDate === s.deliveryDate && v.shipment.sailing === s.sailing),
  );

  if (!lines.length) {
    return (
      <Screen>
        <Title>Your order</Title>
        <p className="py-6 text-mist">
          Your order is empty. Add products from any vendor — they all go in
          this one order.
        </p>
        <ButtonLink href="/buyer/shop">Go to Shop</ButtonLink>
      </Screen>
    );
  }
  if (!plan || !property) return null;

  const productById = new Map(products.map((p) => [p.id, p]));
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const active = plan.shipments.filter((s) => !s.excluded);
  const excluded = plan.shipments.filter((s) => s.excluded);
  // In date order, then time.
  const arrivalKeys = new Set(
    [...active]
      .sort((a, b) => `${a.deliveryDate}${a.eta}`.localeCompare(`${b.deliveryDate}${b.eta}`))
      .map((s) => `${s.deliveryDate}|${s.arrivesAt}|${s.eta}`),
  );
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
  const serviceRates = [
    ...new Set(
      plan.charges.map((d) => Math.round(d.charges.serviceRate * 100)),
    ),
  ];
  // Days whose service charge is the minimum, not the percentage: say so in the label.
  const minimumDays = plan.charges.filter((d) => d.charges.goods > 0 && d.charges.serviceCharge === feeSettings.serviceMinimum && d.charges.goods * d.charges.serviceRate < feeSettings.serviceMinimum);
  // After 10 am a day can still be open for late additions (only vendors that take them, until 2 pm).
  const lateWindow = !closedDay && now >= orderCutoff(day);
  const cutoff = lateWindow ? lastCallFor(day) : orderCutoff(day);
  const lateNames = vendors.filter((v) => v.lateOrders && !v.test).map((v) => v.name);
  const shortfalls = minimumShortfalls(plan.shipments, vendors);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const { order } = await getRepo().placeOrder(
        { ...cart!, deliveryDate: day, ...(property!.po?.mode === "chef" ? { po: poTyped } : {}) },
        session.userName,
      );
      clear(propertyId);
      router.push(`/buyer/orders/${order.id}?sent=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setSending(false);
    }
  }

  const legs: MapLeg[] = active.map((x) => ({
    route: x.route,
    at: null,
    propertyId,
  }));
  const shortName = property.name.replace("Rosewood ", "");

  return (
    <Screen>
      <Link
        href="/buyer/shop"
        className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"
      >
        <Icon name="back" size={20} /> Shop
      </Link>
      <Title>Your order</Title>
      {goneCount > 0 && (
        <p className="mb-2 rounded-2xl bg-sand px-3.5 py-2.5 text-[14px]">
          {goneCount === 1 ? "1 product is" : `${goneCount} products are`} no longer sold by the vendor, so we took {goneCount === 1 ? "it" : "them"} out of your order.
        </p>
      )}

      {/* 1. The only choice the buyer makes: the day */}
      <SectionLabel>When do you need it?</SectionLabel>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {days.map((d) => {
          const c = dayChip(d);
          return (
            <button
              key={d}
              onClick={() => setDay(propertyId, d)}
              aria-pressed={d === day}
              className={cx(
                "min-w-[58px] flex-1 rounded-2xl px-1.5 py-2.5 text-center",
                d === day ? "bg-palm text-white" : "bg-white",
              )}
            >
              <span
                className={cx(
                  "block text-[12.5px]",
                  d === day ? "text-[#cfe3d8]" : "text-mist",
                )}
              >
                {c.top}
              </span>
              <span className="block font-display text-[19px] font-bold">
                {c.bottom.split("/")[0]}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[14px] text-mist">
        {closedDay ? (
          <b className="font-semibold text-coral">
            Orders for {formatDay(closedDay)} have closed. Pick another day.
          </b>
        ) : (
          lateWindow ? (
            <>
              Late additions only, until {friendlyTime(plannerSettings.lateOrdersUntil)}
              {lateNames.length ? ` (${lateNames.join(", ")})` : ""},{" "}
              <b className="font-semibold text-ink">{countdown(cutoff, now)}</b>
            </>
          ) : (
            <>
              Order by {friendlyTime(plannerSettings.orderCutoff)}{" "}
              {formatDay(orderDay(day))},{" "}
              <b className="font-semibold text-ink">{countdown(cutoff, now)}</b>
            </>
          )
        )}
      </p>

      <section className="my-3.5 rounded-card bg-white px-2 pt-2 pb-3.5">
        <IslandMap
          legs={legs}
          focus
          label={shortName}
          className="relative aspect-[2.4] overflow-hidden rounded-2xl bg-sea2"
        />
        <div className="px-2">
          {closedDay ? (
            <p className="mt-2.5 font-semibold">Pick a day to see when it arrives.</p>
          ) : arrivalKeys.size === 1 && active[0] ? (
            <p className="mt-2.5">
              <b>Arrives {lowerRel(dayWord(active[0].deliveryDate, now))}</b> at{" "}
              {active[0].arrivesAt}, around {friendlyTime(active[0].eta)}.
            </p>
          ) : arrivalKeys.size === 0 ? (
            <p className="mt-2.5 font-semibold">Nothing in your order can come this day. See the note below.</p>
          ) : (
            <>
              <p className="mt-2.5 font-bold">
                Arrives in {arrivalKeys.size} deliveries
              </p>
              <ul className="text-[15px]">
                {[...arrivalKeys].map((k) => {
                  const [d, at, eta] = k.split("|");
                  return (
                    <li key={k}>
                      {formatDay(d)}, {at}, around {friendlyTime(eta)}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <p className="mt-1 text-[13.5px] text-mist">
            We tell every vendor where and when to drop, and follow each box
            until it reaches you.
          </p>
          {active
            .filter((x) => x.note)
            .map((x) => (
              <p
                key={x.vendorId}
                className="mt-2 rounded-xl bg-mango-soft px-3 py-2.5 text-[14px]"
              >
                {x.note}
              </p>
            ))}
          {excluded.map((x) => (
            <div key={x.vendorId} className="mt-2 rounded-xl bg-coral-soft px-3 py-2.5 text-[14px] text-coral">
              <p>{x.note}</p>
              <button
                onClick={() => lines.filter((l) => productById.get(l.productId)?.vendorId === x.vendorId).forEach((l) => setQty(propertyId, l.productId, 0))}
                className="mt-1.5 min-h-11 rounded-xl bg-white px-3.5 text-[14px] font-semibold text-coral"
              >
                Remove {vendorById.get(x.vendorId)?.name ?? "its"} items
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Lines by vendor */}
      <SectionLabel>
        {plan.shipments.length} vendor{plan.shipments.length === 1 ? "" : "s"}
      </SectionLabel>
      <div className="rounded-card bg-white px-4">
        {plan.shipments.map((x) => {
          const vendor = vendorById.get(x.vendorId)!;
          const vLines = lines.filter(
            (l) => productById.get(l.productId)?.vendorId === x.vendorId,
          );
          const belowMin = shortfalls.find((m) => m.vendorId === x.vendorId);
          const isOpen = open === x.vendorId || !!belowMin;
          return (
            <div
              key={x.vendorId}
              className={cx(
                "border-b border-line last:border-b-0",
                x.excluded && "opacity-60",
              )}
            >
              <button
                onClick={() => setOpen(isOpen && !belowMin ? null : x.vendorId)}
                aria-expanded={isOpen}
                className="flex min-h-14 w-full items-center gap-2.5 py-[15px] text-left"
              >
                <span className="flex-1">
                  <b className="block">{vendor.name}</b>
                  <span
                    className={cx(
                      "block text-[13.5px]",
                      belowMin ? "font-semibold text-coral" : "text-mist",
                    )}
                  >
                    {`${vLines.length} item${vLines.length === 1 ? "" : "s"}`}
                    {belowMin
                      ? `, under their ${usd(belowMin.minimum)} minimum`
                      : !x.excluded
                        ? `, ${routeLabel[x.route]}`
                        : ""}
                    {x.deliveryDate !== day && !x.excluded
                      ? `, comes ${dayWord(x.deliveryDate, now)}`
                      : ""}
                  </span>
                  {!x.excluded && !isOpen && (
                    <span className="block text-[13.5px] font-semibold text-palm">
                      {cart?.notes[x.vendorId] ? `Note: ${cart.notes[x.vendorId]}` : "Add a note"}
                    </span>
                  )}
                </span>
                <span className="tabular">{usd(x.goods)}</span>
                <Chevron down={isOpen} />
              </button>
              {isOpen && (
                <div className="pb-3">
                  {belowMin && (
                    <p className="mb-2 rounded-xl bg-coral-soft px-3 py-2.5 text-[14px] text-coral">
                      Add {usd(belowMin.missing)} more from {vendor.name}, or
                      remove these lines, to send your order.
                    </p>
                  )}
                  <ul>
                    {vLines.map((l) => {
                      const pr = productById.get(l.productId)!;
                      return (
                        <li
                          key={l.productId}
                          className="flex items-center gap-3 border-b border-line py-3 last:border-b-0"
                        >
                          <ProductIcon
                            category={pr.category}
                            name={pr.name}
                            size={42}
                            product={pr}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="leading-snug font-semibold">
                              {pr.name}
                            </p>
                            <p className="text-[13.5px] text-mist tabular">
                              {pr.pack}, {usd(pr.price)}/{pr.unit}
                              {pr.catchWeight && ", estimate"}
                            </p>
                          </div>
                          <Stepper
                            value={l.qty}
                            unit={pr.unit}
                            typeable
                            onChange={(n) => setQty(propertyId, pr.id, n)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                  {!x.excluded && (
                    <input
                      value={cart?.notes[x.vendorId] ?? ""}
                      onChange={(e) =>
                        setNote(propertyId, x.vendorId, e.target.value)
                      }
                      placeholder={`A note for ${vendor.name} (optional)`}
                      className="mt-2 min-h-12 w-full rounded-[14px] bg-sea px-3.5 text-[15px] outline-mango"
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 3. Money, clearly split */}
      {closedDay && <p className="mt-[18px] font-semibold">Charges update when you pick a day.</p>}
      <section className={cx("mt-[18px] py-1", closedDay && "mt-1 opacity-40")} aria-hidden={!!closedDay}>
        <Row label="Goods" value={usd(totals.goods)} />
        <Row
          label={
            <InfoLabel info={serviceInfo(minimumDays.length && !closedDay ? `This order includes the ${usd(feeSettings.serviceMinimum)} minimum for ${minimumDays.map((d) => formatDay(d.deliveryDate)).join(", ")}.` : undefined)}>
              Service charge
            </InfoLabel>
          }
          value={usd(totals.service)}
        />
        {(totals.gunCreek > 0 || sharesTrip) && (
          <Row label={sharesTrip ? "Transport (same trip as your other order)" : "Transport"} value={usd(totals.gunCreek)} />
        )}
        {totals.freight > 0 && (
          <Row label="Freight" value={usd(totals.freight)} />
        )}
        {feeSettings.cardFeeRate > 0 && (
          <Row label={`Card fee, ${(feeSettings.cardFeeRate * 100).toFixed(1)}%`} value={usd(totals.cardFee)} />
        )}
        <Row strong label={byTransfer ? "To MarketBVI" : "On your card"} value={usd(totals.total)} />
        {byTransfer ? (
          <p className="mt-1.5 text-[13.5px] text-mist">Bank transfer. Final amount set when vendors confirm.</p>
        ) : (
          <p className="mt-1.5 text-[13.5px] text-mist">
            You pay the vendors {usd(totals.goods)} from your bank on pay day. {usd(totals.total)} goes on your card when the vendors confirm,
            using their confirmed boxes and quantities. Vendors pay no commission.
          </p>
        )}
      </section>

      {property.po?.mode === "chef" && (
        <label className="mt-[18px] block text-[15px] font-semibold">
          Your PO number
          <input
            value={poTyped}
            onChange={(e) => setPoTyped(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal"
            placeholder="From your own system"
          />
          <span className="mt-1 block text-[13px] font-normal text-mist">
            Goes on each vendor&rsquo;s purchase order{active.length > 1 ? `, with the vendor\u2019s code (${poTyped.trim() || "4471"}-${vendors.find((v) => v.id === active[0]?.vendorId)?.short ?? "MF"})` : ""}.
          </span>
        </label>
      )}
      {error && (
        <p className="mt-3 text-center font-semibold text-coral">{error}</p>
      )}
      {shortfalls.length > 0 && (
        <p className="mt-3 text-center text-[14px] font-semibold text-coral">
          {shortfalls.length === 1
            ? `${shortfalls[0].vendorName} is below its minimum`
            : `${shortfalls.length} vendors are below their minimum`}
        </p>
      )}
      {property?.hold && <p className="mb-2 font-semibold text-coral">{holdText(property)}</p>}
      <Button
        size="big"
        onClick={send}
        disabled={
          sending || !!closedDay || active.length === 0 || excluded.length > 0 || shortfalls.length > 0 || !!property?.hold
        }
      >
        {sending
          ? "Sending…"
          : excluded.length
            ? "Remove the items marked in red first"
            : `Place order with ${active.length} vendor${active.length === 1 ? "" : "s"}`}
      </Button>
    </Screen>
  );
}
