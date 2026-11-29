"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { Card, ButtonLink, Screen, Title } from "@/components/ui";
import { countdown, formatDay, friendlyTime, eveningBefore } from "@/domain/dates";
import { deliveryDayOptions, orderCutoff } from "@/domain/planner";
import { plannerSettings } from "@/domain/settings";
import { orderPendingCount as orderChangeCount } from "@/domain/answers";
import { readyToCheckIn } from "@/domain/delivery";
import { useCart, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function Home() {
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);
  const { data: full = [] } = useRepo(
    async (r) => Promise.all((await r.listOrders(propertyId)).map((o) => r.getOrder(propertyId, o.id))).then((xs) => xs.filter((x) => x !== null)),
    [propertyId],
  );
  const cartLines = useCart((s) => s.carts[propertyId]?.lines.length ?? 0);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const next = deliveryDayOptions(now, 1)[0];
  const active = full.filter((f) => f.order.status !== "closed");
  const toReview = active.filter((f) => orderChangeCount(f.vendorOrders) > 0);
  const toCheckIn = active.flatMap((f) => f.vendorOrders.filter(readyToCheckIn).map((vo) => ({ order: f.order, vo })));
  const statusLine = (f: (typeof full)[number]) => {
    const n = orderChangeCount(f.vendorOrders);
    const waiting = f.vendorOrders.filter((v) => v.status === "sent").length;
    if (n) return `${n} change${n === 1 ? "" : "s"} to review`;
    if (waiting) return `waiting for ${waiting} vendor${waiting === 1 ? "" : "s"} to confirm`;
    const status = { ordered: "", confirmed: "all vendors confirmed", on_the_way: "on the way", arrived: "arrived — check in", checked_in: "checked in", closed: "closed" }[f.order.status];
    if (status) return status;
    return "all vendors confirmed";
  };

  return (
    <Screen>
      <Title kicker={`Good to see you, ${session.userName.split(/[ ,]+/).pop()}`} right={<AccountMenu />}>
        {property?.name}
      </Title>

      <Card className="bg-palm text-white">
        <p className="text-sm font-semibold text-white/75">Next delivery you can order for</p>
        <p className="font-display text-3xl font-bold">{formatDay(next)}</p>
        <p className="mt-1 text-white/85">
          Order by {friendlyTime(plannerSettings.orderCutoff)} {formatDay(eveningBefore(next))} · {countdown(orderCutoff(next), now)}
        </p>
        <ButtonLink href={cartLines ? "/buyer/cart" : "/buyer/shop"} variant="secondary" full className="mt-4 border-0">
          {cartLines ? `Finish your order (${cartLines} item${cartLines === 1 ? "" : "s"})` : "Start an order"}
        </ButtonLink>
      </Card>

      {toReview.map((f) => (
        <Link key={f.order.id} href={`/buyer/orders/${f.order.id}`} className="mt-4 block rounded-2xl border border-coral/40 bg-coral/5 p-4">
          <p className="font-display text-lg font-bold text-coral">
            {orderChangeCount(f.vendorOrders)} change{orderChangeCount(f.vendorOrders) === 1 ? "" : "s"} to your {formatDay(f.order.requestedDate).split(" ")[0]} order
          </p>
          <p className="text-sm text-ink/70">Answer tonight by {friendlyTime(plannerSettings.changesAnswerBy)} → Review</p>
        </Link>
      ))}

      {toCheckIn.length > 0 && (
        <Link href={`/buyer/orders/${toCheckIn[0].order.id}`} className="mt-4 block rounded-2xl border border-palm/40 bg-white p-4">
          <p className="font-display text-lg font-bold text-palm">
            {toCheckIn.length} deliver{toCheckIn.length === 1 ? "y" : "ies"} to check in
          </p>
          <p className="text-sm text-ink/70">Count the boxes, then each line → Check in</p>
        </Link>
      )}

      <h2 className="mt-6 mb-2 text-lg font-bold">Your orders</h2>
      {active.length === 0 ? (
        <p className="text-ink/60">No open orders.</p>
      ) : (
        <ul className="space-y-2">
          {active.slice(0, 5).map(({ order: o, ...f }) => (
            <li key={o.id}>
              <Link href={`/buyer/orders/${o.id}`} className="flex items-center justify-between rounded-2xl border border-line bg-white px-4 py-3">
                <span>
                  <span className="block font-semibold">For {formatDay(o.requestedDate)}</span>
                  <span className="text-sm text-ink/60">
                    {o.id} · {o.vendorOrderIds.length} vendor{o.vendorOrderIds.length === 1 ? "" : "s"} · {statusLine({ order: o, ...f })}
                  </span>
                </span>
                <span className="text-palm">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-8 text-center text-sm text-ink/45">Pay arrives with flow 5.</p>
    </Screen>
  );
}
