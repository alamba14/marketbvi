"use client";
// Vendor: where each of my orders is, from drop to the kitchen, with the box count at each step.
import Link from "next/link";
import { AccountMenu } from "@/components/AccountMenu";
import { BoxChain } from "@/components/BoxChain";
import { Empty, Pill, Screen, Title } from "@/components/ui";
import { formatDay } from "@/domain/dates";
import { chain } from "@/domain/delivery";
import { routeLabel } from "@/domain/planner";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function OnTheWay() {
  const vendorId = useSession((s) => s.session!.vendorId!);
  const { data: queue = [], loading } = useRepo((r) => r.listVendorOrders(vendorId), [vendorId]);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);

  const moving = queue
    .filter((v) => v.status !== "sent" && v.status !== "removed")
    .sort((a, b) => a.shipment.deliveryDate.localeCompare(b.shipment.deliveryDate));
  const credits = queue.flatMap((v) => v.credits.filter((c) => c.status === "requested").map(() => v.id));

  return (
    <Screen>
      <Title kicker={vendors.find((v) => v.id === vendorId)?.name} right={<AccountMenu />}>
        On the way
      </Title>
      {credits.length > 0 && (
        <p className="mb-3 rounded-xl border border-mango/40 bg-white px-3 py-2 text-[15px] font-semibold">
          {credits.length} credit request{credits.length === 1 ? "" : "s"} to answer — open the order below.
        </p>
      )}
      {!loading && moving.length === 0 && <Empty title="Nothing on the way">Confirmed orders appear here with their box count at every hand-over.</Empty>}
      <ul className="space-y-3">
        {moving.map((vo) => {
          const steps = chain(vo);
          const off = steps.some((s) => s.ok === false);
          const last = [...steps].reverse().find((s) => s.ok !== null);
          const openCredits = vo.credits.filter((c) => c.status === "requested").length;
          return (
            <li key={vo.id}>
              <Link href={`/vendor/orders/${vo.id}`} className="block rounded-2xl border border-line bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink/60">{vo.id}</span>
                  {openCredits ? <Pill tone="mango">{openCredits} credit{openCredits === 1 ? "" : "s"} to answer</Pill> : off ? <Pill tone="coral">Count off</Pill> : <Pill tone="palm">{last?.label}</Pill>}
                </div>
                <p className="mt-1 font-display text-xl font-bold">{props.find((p) => p.id === vo.propertyId)?.name}</p>
                <p className="text-sm text-ink/65">
                  {formatDay(vo.shipment.deliveryDate)} · {routeLabel[vo.shipment.route]}
                </p>
                <BoxChain vo={vo} />
              </Link>
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
