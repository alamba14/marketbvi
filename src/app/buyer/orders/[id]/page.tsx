"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { orderSteps, vendorStatusLabel } from "@/components/status";
import { Card, Empty, Pill, Row, Screen, Title, cx } from "@/components/ui";
import { addDays, formatDay, formatTimestamp, friendlyTime } from "@/domain/dates";
import { usd } from "@/domain/money";
import { confirmedGoods, describeChange, orderChangeCount } from "@/domain/confirm";
import { routeLabel } from "@/domain/planner";
import { plannerSettings } from "@/domain/settings";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const justSent = useSearchParams().get("sent") === "1";
  const propertyId = useSession((s) => s.session!.propertyId!);
  const { data, loading } = useRepo((r) => r.getOrder(propertyId, id), [propertyId, id]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);

  if (loading) return null;
  if (!data)
    return (
      <Screen>
        <Empty title="Order not found">It may belong to another property.</Empty>
      </Screen>
    );

  const { order, vendorOrders } = data;
  const vendorName = (vid: string) => vendors.find((v) => v.id === vid)?.name ?? vid;
  const stepIdx = orderSteps.findIndex((s) => s.key === order.status);
  const changes = orderChangeCount(vendorOrders);
  const firstDelivery = vendorOrders.map((v) => v.shipment.deliveryDate).sort()[0];

  return (
    <Screen>
      <Link href="/buyer/orders" className="mb-2 inline-block text-sm font-semibold text-palm">← Orders</Link>
      <Title kicker={order.id}>For {formatDay(order.requestedDate)}</Title>

      {justSent && (
        <Card className="mb-4 border-palm/30 bg-palm text-white">
          <p className="font-display text-xl font-bold">Sent to {vendorOrders.length} vendor{vendorOrders.length === 1 ? "" : "s"}</p>
          <p className="mt-1 text-white/85">
            They confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} {formatDay(addDays(firstDelivery, -1))}. Any short, swap or price change shows up here
            the evening before — never at the dock.
          </p>
        </Card>
      )}

      {changes > 0 && (
        <Card className="mb-4 border-l-4 border-coral/60 border-l-coral">
          <p className="font-display text-xl font-bold text-coral">
            {changes} change{changes === 1 ? "" : "s"} to review — answer by {friendlyTime(plannerSettings.changesAnswerBy)} {formatDay(addDays(firstDelivery, -1))}
          </p>
          <p className="mt-1 text-[15px] text-ink/75">
            Each change is marked in red below. If there&rsquo;s no answer by then, the 9:30 rule applies: we send what&rsquo;s available, decline swaps and price rises, and accept a new day.
          </p>
          <p className="mt-2 text-sm text-ink/50">Answer buttons arrive with flow 3.</p>
        </Card>
      )}

      {/* Status track */}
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

      {vendorOrders.map((vo) => {
        const st = vendorStatusLabel[vo.status];
        const goods = confirmedGoods(vo);
        return (
          <Card key={vo.id} className="mt-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">{vendorName(vo.vendorId)}</h2>
                <p className="text-sm text-ink/65">
                  {routeLabel[vo.shipment.route]} · {formatDay(vo.shipment.deliveryDate)}, {vo.shipment.arrivesAt}, around {friendlyTime(vo.shipment.eta)}
                </p>
              </div>
              <Pill tone={st.tone}>{st.buyer}</Pill>
            </div>
            <ul className="mt-2 divide-y divide-line text-[15px]">
              {vo.lines.map((l) => (
                <li key={l.id} className="py-1.5">
                  <div className="flex justify-between gap-3">
                    <span className={l.change && l.change.kind !== "price" && l.change.kind !== "short" ? "text-ink/45 line-through" : ""}>
                      {l.qtyOrdered} {l.unit} · {l.name}
                    </span>
                    <span className="tabular-nums text-ink/70">{usd(l.price * l.qtyOrdered)}</span>
                  </div>
                  {l.change && <p className="text-sm font-semibold text-coral">{describeChange(l)}</p>}
                </li>
              ))}
              {vo.newDayOffer && (
                <li className="py-1.5 text-sm font-semibold text-coral">
                  Can&rsquo;t make {formatDay(vo.shipment.deliveryDate)} — offers {formatDay(vo.newDayOffer)}
                </li>
              )}
            </ul>
            <Row strong label={vo.status === "sent" ? "Goods" : "Goods as confirmed"} value={usd(goods)} />
            {vo.boxesPacked !== null && <p className="text-sm text-ink/60">{vo.boxesPacked} box{vo.boxesPacked === 1 ? "" : "es"} packed</p>}
            {vo.vendorNote && <p className="mt-1 rounded-lg bg-sand/60 px-3 py-2 text-sm">{vendorName(vo.vendorId)}: {vo.vendorNote}</p>}
            {vo.note && <p className="mt-1 rounded-lg bg-sea px-3 py-2 text-sm">Your note: {vo.note}</p>}
          </Card>
        );
      })}

      <Card className="mt-3">
        <h2 className="mb-1 font-bold">MarketBVI charges {order.status === "ordered" ? "(estimate)" : "(from packed boxes)"}</h2>
        {order.estimatedCharges.map((d) => (
          <div key={d.deliveryDate} className="mb-2">
            {order.estimatedCharges.length > 1 && <p className="text-sm font-semibold text-ink/60">{formatDay(d.deliveryDate)}</p>}
            <Row label={`Service charge ${Math.round(d.charges.serviceRate * 100)}%`} value={usd(d.charges.serviceCharge)} />
            {d.charges.gunCreek > 0 && <Row label="Gun Creek hand-over" value={usd(d.charges.gunCreek)} />}
            {d.charges.freight > 0 && <Row label="Speedy's freight" value={usd(d.charges.freight)} />}
            <Row label="Card fee" value={usd(d.charges.cardFee)} />
            <Row strong label="To your card when vendors confirm" value={usd(d.charges.total)} />
          </div>
        ))}
      </Card>

      <Card className="mt-3">
        <h2 className="mb-2 font-bold">Order messages</h2>
        <ul className="space-y-2">
          {order.events.map((e, i) => (
            <li key={i} className="text-[15px]">
              <p>{e.text}</p>
              <p className="text-xs text-ink/50">
                {e.who}
                {e.onBehalfOf && ` for ${e.onBehalfOf}`} · {formatTimestamp(e.at)}
              </p>
            </li>
          ))}
        </ul>
      </Card>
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
