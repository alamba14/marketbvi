"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { OrderMessages } from "@/components/OrderMessages";
import { OrderVendorCards } from "@/components/OrderVendorCards";
import { orderSteps } from "@/components/status";
import { Card, Empty, Row, Screen, Title, cx } from "@/components/ui";
import { orderPendingCount } from "@/domain/answers";
import { changeCount } from "@/domain/confirm";
import { formatDay, friendlyTime, eveningBefore } from "@/domain/dates";
import { usd } from "@/domain/money";
import { plannerSettings } from "@/domain/settings";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const justSent = useSearchParams().get("sent") === "1";
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data, loading } = useRepo((r) => r.getOrder(propertyId, id), [propertyId, id]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: products = [] } = useRepo((r) => r.listProducts(propertyId), [propertyId]);
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);
  const now = useNow();
  const { data: charges = [] } = useRepo((r) => r.listCardCharges(propertyId), [propertyId]);

  if (loading || !property) return null;
  if (!data)
    return (
      <Screen>
        <Empty title="Order not found">It may belong to another property.</Empty>
      </Screen>
    );

  const { order, vendorOrders } = data;
  const stepIdx = orderSteps.findIndex((s) => s.key === order.status);
  const firstDelivery = order.requestedDate;
  const pending = orderPendingCount(vendorOrders);
  const hadChanges = vendorOrders.some((v) => changeCount(v) > 0);
  const waiting = vendorOrders.filter((v) => v.status === "sent").length;

  return (
    <Screen>
      <Link href="/buyer/orders" className="mb-2 inline-block text-sm font-semibold text-palm">← Orders</Link>
      <Title kicker={order.id}>For {formatDay(order.requestedDate)}</Title>

      {justSent && waiting === vendorOrders.length && (
        <Card className="mb-4 border-palm/30 bg-palm text-white">
          <p className="font-display text-xl font-bold">Sent to {vendorOrders.length} vendor{vendorOrders.length === 1 ? "" : "s"}</p>
          <p className="mt-1 text-white/85">
            They confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} {formatDay(eveningBefore(firstDelivery))}. Any short, swap or price change shows up here the evening before — never at the dock.
          </p>
        </Card>
      )}

      {pending > 0 && (
        <Card className="mb-4 border-l-4 border-coral/60 border-l-coral">
          <p className="font-display text-xl font-bold text-coral">
            {pending} change{pending === 1 ? "" : "s"} to answer by {friendlyTime(plannerSettings.changesAnswerBy)} {formatDay(eveningBefore(firstDelivery))}
          </p>
          <p className="mt-1 text-[15px] text-ink/75">
            Answer each one below. Anything unanswered by then follows the 9:30 rule: we send what&rsquo;s available, decline swaps and price rises, and accept a new day.
          </p>
        </Card>
      )}
      {pending === 0 && hadChanges && (
        <Card className="mb-4 border-l-4 border-palm/40 border-l-palm">
          <p className="font-display text-lg font-bold text-palm">All changes answered</p>
          <p className="text-[15px] text-ink/70">Vendors have your answers. {waiting ? `Waiting for ${waiting} vendor${waiting === 1 ? "" : "s"} to confirm.` : "Nothing else to do tonight."}</p>
        </Card>
      )}

      <Card>
        <ol className="flex justify-between">
          {orderSteps.map((s, i) => (
            <li key={s.key} className="flex flex-1 flex-col items-center text-center">
              <span className={cx("mb-1 h-2.5 w-full", i === 0 ? "rounded-l-full" : "", i === orderSteps.length - 1 ? "rounded-r-full" : "", i <= stepIdx ? "bg-palm" : "bg-sea")} />
              <span className={cx("text-[11px] font-semibold", i <= stepIdx ? "text-palm" : "text-ink/45")}>{s.label}</span>
            </li>
          ))}
        </ol>
      </Card>

      <OrderVendorCards vendorOrders={vendorOrders} vendors={vendors} products={products} property={property} actor={{ who: session.userName }} now={now} checkInHref={(vo) => `/buyer/orders/${order.id}/check-in/${vo.id}`} />

      <Card className="mt-3">
        <h2 className="mb-1 font-bold">MarketBVI charges</h2>
        {order.estimatedCharges.map((d) => {
          const ch = charges.find((c) => c.kind === "order" && c.orderId === order.id && c.deliveryDate === d.deliveryDate);
          const rows = ch
            ? { service: ch.service, gunCreek: ch.gunCreek, freight: ch.freight, cardFee: ch.cardFee, total: ch.amount, rate: d.charges.serviceRate }
            : { service: d.charges.serviceCharge, gunCreek: d.charges.gunCreek, freight: d.charges.freight, cardFee: d.charges.cardFee, total: d.charges.total, rate: d.charges.serviceRate };
          return (
            <div key={d.deliveryDate} className="mb-2">
              {order.estimatedCharges.length > 1 && <p className="text-sm font-semibold text-ink/60">{formatDay(d.deliveryDate)}</p>}
              <Row label={`Service charge ${Math.round(rows.rate * 100)}%`} value={usd(rows.service)} />
              {rows.gunCreek > 0 && <Row label="Gun Creek hand-over" value={usd(rows.gunCreek)} />}
              {rows.freight > 0 && <Row label="Speedy's freight" value={usd(rows.freight)} />}
              <Row label="Card fee 3.5%" value={usd(rows.cardFee)} />
              {!ch && <Row strong label="To your card when vendors confirm (estimate)" value={usd(rows.total)} />}
              {ch && ch.status !== "failed" && <Row strong label={`Charged to ${ch.card}`} value={usd(rows.total)} />}
              {ch?.status === "failed" && <Row strong label={<span className="text-coral">Card charge failed — see Pay</span>} value={usd(rows.total)} />}
            </div>
          );
        })}
        <p className="text-xs text-ink/55">Shorts and approved credits adjust the service charge in one refund or top-up per week. Goods are paid to vendors by your bank at month end.</p>
      </Card>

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
