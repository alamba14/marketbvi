"use client";
import Link from "next/link";
import { AccountMenu } from "@/components/AccountMenu";
import { orderSteps } from "@/components/status";
import { ButtonLink, Empty, Pill, Screen, Title } from "@/components/ui";
import { formatDay, formatTimestamp } from "@/domain/dates";
import { usd } from "@/domain/money";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function Orders() {
  const propertyId = useSession((s) => s.session!.propertyId!);
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);
  const { data: orders, loading } = useRepo((r) => r.listOrders(propertyId), [propertyId]);

  return (
    <Screen>
      <Title kicker={property?.name} right={<AccountMenu />}>
        Orders
      </Title>
      {!loading && !orders?.length && (
        <Empty title="No orders yet">
          <ButtonLink href="/buyer/shop" className="mt-2">Start an order</ButtonLink>
        </Empty>
      )}
      <ul className="space-y-3">
        {orders?.map((o) => {
          const goods = o.estimatedCharges.reduce((n, d) => n + d.charges.goods, 0);
          const step = orderSteps.find((s) => s.key === o.status)?.label ?? o.status;
          return (
            <li key={o.id}>
              <Link href={`/buyer/orders/${o.id}`} className="block rounded-2xl border border-line bg-white p-4 active:scale-[0.99]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink/60">{o.id}</span>
                  <Pill tone="mango">{step}</Pill>
                </div>
                <p className="mt-1 font-display text-xl font-bold">For {formatDay(o.requestedDate)}</p>
                <p className="text-sm text-ink/65">
                  {o.vendorOrderIds.length} vendor{o.vendorOrderIds.length === 1 ? "" : "s"} · {usd(goods)} goods · placed {formatTimestamp(o.placedAt)}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
