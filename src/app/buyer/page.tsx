"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { Card, ButtonLink, Screen, Title } from "@/components/ui";
import { addDays, countdown, formatDay, friendlyTime } from "@/domain/dates";
import { deliveryDayOptions, orderCutoff } from "@/domain/planner";
import { plannerSettings } from "@/domain/settings";
import { useCart, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function Home() {
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);
  const { data: orders = [] } = useRepo((r) => r.listOrders(propertyId), [propertyId]);
  const cartLines = useCart((s) => s.carts[propertyId]?.lines.length ?? 0);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const next = deliveryDayOptions(now, 1)[0];
  const active = orders.filter((o) => o.status !== "closed");

  return (
    <Screen>
      <Title kicker={`Good to see you, ${session.userName.split(/[ ,]+/).pop()}`} right={<AccountMenu />}>
        {property?.name}
      </Title>

      <Card className="bg-palm text-white">
        <p className="text-sm font-semibold text-white/75">Next delivery you can order for</p>
        <p className="font-display text-3xl font-bold">{formatDay(next)}</p>
        <p className="mt-1 text-white/85">
          Order by {friendlyTime(plannerSettings.orderCutoff)} {formatDay(addDays(next, -1))} · {countdown(orderCutoff(next), now)}
        </p>
        <ButtonLink href={cartLines ? "/buyer/cart" : "/buyer/shop"} variant="secondary" full className="mt-4 border-0">
          {cartLines ? `Finish your order (${cartLines} item${cartLines === 1 ? "" : "s"})` : "Start an order"}
        </ButtonLink>
      </Card>

      <h2 className="mt-6 mb-2 text-lg font-bold">On the way</h2>
      {active.length === 0 ? (
        <p className="text-ink/60">No open orders.</p>
      ) : (
        <ul className="space-y-2">
          {active.slice(0, 5).map((o) => (
            <li key={o.id}>
              <Link href={`/buyer/orders/${o.id}`} className="flex items-center justify-between rounded-2xl border border-line bg-white px-4 py-3">
                <span>
                  <span className="block font-semibold">For {formatDay(o.requestedDate)}</span>
                  <span className="text-sm text-ink/60">
                    {o.id} · {o.vendorOrderIds.length} vendor{o.vendorOrderIds.length === 1 ? "" : "s"} · waiting for confirmations
                  </span>
                </span>
                <span className="text-palm">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-8 text-center text-sm text-ink/45">Changes to review, check-in and Pay arrive with flows 3–5.</p>
    </Screen>
  );
}
