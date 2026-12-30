"use client";
import { serviceInfo } from "@/components/labels";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { OrderMessages } from "@/components/OrderMessages";
import { OrderVendorCards } from "@/components/OrderVendorCards";
import { Icon } from "@/components/Icon";
import { IslandMap, mapLeg } from "@/components/IslandMap";
import { OrderTimeline } from "@/components/OrderTimeline";
import { headline, placeWords } from "@/components/orderText";
import { Empty, Pill, Row, Screen, SectionLabel, Title, InfoLabel } from "@/components/ui";
import { orderPendingCount, ruleName } from "@/domain/answers";
import { changeCount } from "@/domain/confirm";
import { formatDay, friendlyTime, orderDay } from "@/domain/dates";
import { usd } from "@/domain/money";
import { paySettings, plannerSettings } from "@/domain/settings";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { useCan } from "@/state/useCan";
import { keepCheckInCopy, keepScreens } from "@/state/offlineCheckIn";

function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const justSent = useSearchParams().get("sent") === "1";
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const byTransfer = paySettings.collectBy === "bank_transfer"; // trial: no card charges (founder 11/12)
  const { data, loading } = useRepo(
    (r) => r.getOrder(propertyId, id),
    [propertyId, id],
  );
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: products = [] } = useRepo(
    (r) => r.listProducts(propertyId),
    [propertyId],
  );
  const { data: property } = useRepo(
    (r) => r.getProperty(propertyId),
    [propertyId],
  );
  const now = useNow();
  const canOrder = useCan("order");
  const canPay = useCan("money");
  const { data: charges = [] } = useRepo(
    (r) => (canPay ? r.listCardCharges(propertyId) : Promise.resolve([])),
    [propertyId, canPay],
  );
  // Keep what check-in needs on the phone, so the kitchen can check in with no signal.
  useEffect(() => {
    if (!data || !products.length) return;
    keepCheckInCopy(data, vendors, products);
    keepScreens(
      data.vendorOrders
        .filter(
          (v) =>
            !v.checkIn &&
            ["dropped", "in_transit", "handed_over"].includes(v.status),
        )
        .map((v) => `/buyer/orders/${data.order.id}/check-in/${v.id}`),
    );
  }, [data, vendors, products]);

  if (loading || !property) return null;
  if (!data)
    return (
      <Screen>
        <Empty title="Order not found">
          It may belong to another property.
        </Empty>
      </Screen>
    );

  const { order, vendorOrders } = data;
  const firstDelivery = order.requestedDate;
  const pending = orderPendingCount(vendorOrders);
  const hadChanges = vendorOrders.some((v) => changeCount(v) > 0);
  const waiting = vendorOrders.filter((v) => v.status === "sent").length;

  const live = vendorOrders.filter((v) => v.status !== "removed");
  const deliveryDays = [...new Set(live.map((v) => v.shipment.deliveryDate))].sort();
  const shortName = property.name.replace("Rosewood ", "");
  const done = order.status === "checked_in" || order.status === "closed";

  return (
    <Screen>
      <Link
        href="/buyer/orders"
        className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"
      >
        <Icon name="back" size={20} /> Orders
      </Link>
      <Title
        size="md"
        kicker={
          deliveryDays.length > 1
            ? `${done ? "Arrived" : "Arrives"} ${deliveryDays.map((d) => formatDay(d)).join(" and ")}, ${placeWords(vendorOrders)}`
            : done
              ? `Arrived ${formatDay(order.requestedDate)}`
              : `Arrives ${formatDay(deliveryDays[0] ?? order.requestedDate)}, ${placeWords(vendorOrders)}`
        }
        sub={order.id}
      >
        {headline(order, vendorOrders)}
      </Title>

      <IslandMap
        legs={live.map(mapLeg)}
        focus
        label={shortName}
        className="relative -mx-1.5 my-3.5 aspect-[1.6] overflow-hidden rounded-[28px] bg-sea2"
      />

      {justSent && waiting === vendorOrders.length && (
        <div className="my-2.5 rounded-card bg-palm p-[18px] text-white">
          <p className="font-display text-[20px] font-bold">
            Sent to {vendorOrders.length} vendor
            {vendorOrders.length === 1 ? "" : "s"}
          </p>
          <p className="mt-1 text-white/85">
            They confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} the
            weekday before each delivery (
            {deliveryDays.map((d) => formatDay(orderDay(d))).join(", ")}).
            Any short, swap or price change shows up here then, never at the
            dock.
          </p>
        </div>
      )}

      {pending > 0 && (
        <div className="my-3 rounded-card bg-white p-4 shadow-[inset_0_0_0_2px_var(--color-mango)]">
          <h2 className="text-[20px] font-bold">
            {pending} change{pending === 1 ? "" : "s"} to review
          </h2>
          <p className="mt-1 text-[14px] text-mist">
            {canOrder ? "Answer by" : "Someone who orders answers by"}{" "}
            {friendlyTime(plannerSettings.changesAnswerBy)}{" "}
            {formatDay(orderDay(firstDelivery))} so vendors pack the right
            thing. Anything unanswered follows the {ruleName()}: we send
            what&rsquo;s available, decline swaps and price rises, and accept a
            new day.
          </p>
        </div>
      )}
      {pending === 0 && hadChanges && (
        <p className="my-3 rounded-2xl bg-palm-soft px-4 py-3 text-[15px] text-palm">
          <b>All changes answered.</b>{" "}
          {waiting
            ? `Waiting for ${waiting} vendor${waiting === 1 ? "" : "s"} to confirm.`
            : "Nothing else to do for now."}
        </p>
      )}

      <OrderTimeline vendorOrders={vendorOrders} />

      <SectionLabel>
        {live.length} vendor{live.length === 1 ? "" : "s"}
      </SectionLabel>
      <OrderVendorCards
        vendorOrders={vendorOrders}
        vendors={vendors}
        products={products}
        property={property}
        actor={{ who: session.userName }}
        now={now}
        checkInHref={(vo) => `/buyer/orders/${order.id}/check-in/${vo.id}`}
        canAnswerChanges={canOrder}
      />

      {canPay && (
        <section className="mt-[18px] py-1">
          {order.estimatedCharges.map((d) => {
            const ch = charges.find(
              (c) =>
                c.kind === "order" &&
                c.orderId === order.id &&
                c.deliveryDate === d.deliveryDate,
            );
            const rows = ch
              ? {
                  service: ch.service,
                  gunCreek: ch.gunCreek,
                  freight: ch.freight,
                  cardFee: ch.cardFee,
                  total: ch.amount,
                  rate: d.charges.serviceRate,
                }
              : {
                  service: d.charges.serviceCharge,
                  gunCreek: d.charges.gunCreek,
                  freight: d.charges.freight,
                  cardFee: d.charges.cardFee,
                  total: d.charges.total,
                  rate: d.charges.serviceRate,
                };
            return (
              <div key={d.deliveryDate} className="mb-2">
                {order.estimatedCharges.length > 1 && (
                  <p className="text-[14px] font-semibold text-mist">
                    {formatDay(d.deliveryDate)}
                  </p>
                )}
                <Row
                  label={<InfoLabel info={serviceInfo(rows.rate ? `This order: ${Math.round(rows.rate * 100)}%.` : undefined)}>Service charge</InfoLabel>}
                  value={usd(rows.service)}
                />
                {rows.gunCreek > 0 && (
                  <Row label="Transport" value={usd(rows.gunCreek)} />
                )}
                {rows.freight > 0 && (
                  <Row label="Freight" value={usd(rows.freight)} />
                )}
                {rows.cardFee !== 0 && <Row label="Card fee" value={usd(rows.cardFee)} />}
                {!ch && (
                  <Row strong label={paySettings.collectBy === "bank_transfer" ? "To MarketBVI" : "On your card"} value={usd(rows.total)} />
                )}
                {ch && (ch.status === "owed" || ch.status === "paid") && (
                  <Row
                    strong
                    label={
                      <span className="flex items-center gap-2">
                        To MarketBVI <Pill tone={ch.status === "paid" ? "palm" : "mango"}>{ch.status === "paid" ? "Paid" : "To pay"}</Pill>
                      </span>
                    }
                    value={usd(rows.total)}
                  />
                )}
                {ch && ch.status !== "failed" && ch.status !== "owed" && ch.status !== "paid" && (
                  <Row
                    strong
                    label={`Charged to ${ch.card}`}
                    value={usd(rows.total)}
                  />
                )}
                {ch?.status === "failed" && (
                  <Row
                    strong
                    label={
                      <span className="text-coral">Card charge failed</span>
                    }
                    value={usd(rows.total)}
                  />
                )}
              </div>
            );
          })}
          {charges
            .filter((c) => c.kind === "transport" && c.orderId === order.id)
            .map((c) => (
              <Row
                key={c.id}
                label={`Extra run to Gun Creek, ${c.deliveryDate ? formatDay(c.deliveryDate) : ""}${c.status === "failed" ? " (card failed)" : c.status === "owed" ? " (to pay by transfer)" : ""}`}
                value={usd(c.amount)}
              />
            ))}
          <p className="text-[13.5px] text-mist">
            {charges.some((c) => c.orderId === order.id)
              ? ""
              : byTransfer
                ? "Recorded when the vendors confirm (or count the boxes at the drop), to pay MarketBVI by bank transfer. "
                : "Charged when the vendors confirm. "}
            {byTransfer
              ? "Shorts and approved credits come off the next transfer."
              : "Shorts and approved credits adjust the service charge in one refund or top-up per week."} Goods are paid to the vendors from your bank on
            pay day.
          </p>
        </section>
      )}

      <OrderMessages events={order.events} />
    </Screen>
  );
}

export default function Page() {
  return (
    <Suspense>
      <OrderDetail />
    </Suspense>
  );
}
