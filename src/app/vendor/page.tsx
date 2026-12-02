"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { vendorStatusLabel } from "@/components/status";
import { Empty, Pill, Screen, Title } from "@/components/ui";
import { countdown, formatDay, friendlyTime } from "@/domain/dates";
import { usd } from "@/domain/money";
import { finalGoods, pendingCount } from "@/domain/answers";
import { changeCount } from "@/domain/confirm";
import { routeLabel } from "@/domain/planner";
import { plannerSettings } from "@/domain/settings";
import type { VendorOrder } from "@/domain/types";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function VendorToday() {
  const vendorId = useSession((s) => s.session!.vendorId!);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: queue = [], loading } = useRepo((r) => r.listVendorOrders(vendorId), [vendorId]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const vendor = vendors.find((v) => v.id === vendorId);
  const byDay = new Map<string, VendorOrder[]>();
  for (const vo of [...queue].sort((a, b) => a.shipment.deliveryDate.localeCompare(b.shipment.deliveryDate))) {
    byDay.set(vo.shipment.deliveryDate, [...(byDay.get(vo.shipment.deliveryDate) ?? []), vo]);
  }

  return (
    <Screen>
      <Title kicker={vendor?.name}>
        Today
      </Title>

      {!loading && queue.length === 0 && <Empty title="No orders yet">New orders from hotels and restaurants appear here within a minute.</Empty>}

      {[...byDay].map(([day, list]) => {
        const confirmBy = new Date(list[0].confirmBy);
        const late = confirmBy < now;
        return (
          <section key={day} className="mb-6">
            <div className="mt-6 mb-2.5 flex flex-col items-start gap-1.5">
              <h2 className="text-[21px] font-bold">For {formatDay(day)}</h2>
              <Pill tone={late ? "coral" : "mango"}>
                Pack and confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} · {countdown(confirmBy, now)}
              </Pill>
            </div>
            <ul className="space-y-2">
              {list.map((vo) => {
                const st = vendorStatusLabel[vo.status];
                const goods = finalGoods(vo);
                const pend = pendingCount(vo);
                return (
                  <li key={vo.id}>
                    <Link href={`/vendor/orders/${vo.id}`} className="block rounded-card bg-white p-4 active:scale-[0.99]">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-mist">{vo.id}</span>
                        <Pill tone={vo.status === "sent" ? st.tone : pend ? "mango" : st.tone}>
                          {vo.status === "sent" ? st.vendor : pend ? `Kitchen answering ${pend}` : changeCount(vo) ? "Answers in" : st.vendor}
                        </Pill>
                      </div>
                      <p className="mt-1 font-display text-xl font-bold">{props.find((p) => p.id === vo.propertyId)?.name}</p>
                      <p className="text-sm text-mist">
                        {vo.lines.length} line{vo.lines.length === 1 ? "" : "s"} · {usd(goods)} · {routeLabel[vo.shipment.route]}, drop by {vo.shipment.dropBy}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </Screen>
  );
}
