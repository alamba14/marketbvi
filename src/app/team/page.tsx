"use client";
// Order desk, first screen: which vendors haven't confirmed tonight.
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { Card, Empty, Pill, Screen, Title, cx } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { changeCount, confirmUrgency, confirmedGoods } from "@/domain/confirm";
import { addDays, countdown, formatDay, friendlyTime, tortolaInstant } from "@/domain/dates";
import { usd } from "@/domain/money";
import { plannerSettings } from "@/domain/settings";
import type { VendorOrder } from "@/domain/types";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function TeamConfirmations() {
  const session = useSession((s) => s.session)!;
  const { data: all = [], loading } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const vendorOf = (vo: VendorOrder) => vendors.find((v) => v.id === vo.vendorId);
  const propName = (vo: VendorOrder) => props.find((p) => p.id === vo.propertyId)?.name ?? "";
  const rank = { late: 0, due_now: 1, waiting: 2 } as const;

  const open = all
    .filter((v) => v.status === "sent")
    .sort((a, b) => rank[confirmUrgency(a, now)] - rank[confirmUrgency(b, now)] || a.confirmBy.localeCompare(b.confirmBy));
  const confirmed = all.filter((v) => v.status !== "sent").sort((a, b) => (b.confirmedAt ?? "").localeCompare(a.confirmedAt ?? ""));
  const late = open.filter((v) => confirmUrgency(v, now) === "late").length;

  return (
    <Screen>
      <Title kicker="MarketBVI order desk" right={<AccountMenu />}>
        Vendor confirmations
      </Title>
      <p className="-mt-2 mb-4 text-ink/65">
        Vendors confirm by {friendlyTime(plannerSettings.vendorConfirmBy)}. From {friendlyTime(plannerSettings.orderDeskCallAt)}, call anyone still open.
        {open.length > 0 && (
          <span className="font-semibold text-ink">
            {" "}
            {open.length} open{late ? `, ${late} late` : ""}.
          </span>
        )}
      </p>

      {!loading && all.length === 0 && <Empty title="No orders yet">Orders appear here as soon as kitchens send them.</Empty>}
      {!loading && all.length > 0 && open.length === 0 && (
        <Card className="mb-4 border-palm/30 bg-palm text-white">
          <p className="font-display text-xl font-bold">Every vendor has confirmed</p>
        </Card>
      )}

      <ul className="space-y-3">
        {open.map((vo) => {
          const vendor = vendorOf(vo);
          const u = confirmUrgency(vo, now);
          const due = tortolaInstant(addDays(vo.shipment.deliveryDate, -1), plannerSettings.vendorConfirmBy);
          return (
            <li key={vo.id}>
              <Card className={cx(u === "late" && "border-coral/50")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink/55">{vo.id}</p>
                    <p className="font-display text-xl font-bold">{vendor?.name}</p>
                    <p className="text-sm text-ink/65">
                      for {propName(vo)} · {formatDay(vo.shipment.deliveryDate)} · {vo.lines.length} line{vo.lines.length === 1 ? "" : "s"} · {usd(confirmedGoods(vo))}
                    </p>
                  </div>
                  {u === "late" ? (
                    <Pill tone="coral">Late — call now</Pill>
                  ) : u === "due_now" ? (
                    <Pill tone="mango">Due now</Pill>
                  ) : (
                    <Pill>Due {friendlyTime(plannerSettings.vendorConfirmBy)} · {countdown(due, now)}</Pill>
                  )}
                </div>
                <div className="mt-2 rounded-lg bg-sea px-3 py-2 text-sm">
                  <span className="font-semibold">Time limit:</span> confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} {formatDay(addDays(vo.shipment.deliveryDate, -1))}.{" "}
                  <span className="text-ink/65">If missed: the chef doesn&rsquo;t know tonight what&rsquo;s coming.</span>
                </div>
                <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
                  <Link href={`/team/confirm/${vo.id}`} className="flex min-h-11 items-center justify-center rounded-xl bg-palm px-3 text-sm font-semibold text-white">
                    Confirmed by phone
                  </Link>
                  <a href={`tel:${vendor?.phone.replace(/\s/g, "")}`} className="flex min-h-11 items-center justify-center rounded-xl border border-palm/25 px-3 text-sm font-semibold text-palm">
                    Call
                  </a>
                  <button
                    onClick={() => getRepo().remindVendor(vo.id, { who: session.userName })}
                    className="min-h-11 rounded-xl border border-palm/25 px-3 text-sm font-semibold text-palm"
                  >
                    Remind{vo.reminders ? ` (${vo.reminders})` : ""}
                  </button>
                </div>
                <p className="mt-1 text-xs text-ink/50">{vendor?.phone}</p>
              </Card>
            </li>
          );
        })}
      </ul>

      {confirmed.length > 0 && (
        <details className="mt-6" open={open.length === 0}>
          <summary className="cursor-pointer text-lg font-bold">Confirmed ({confirmed.length})</summary>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-white">
            {confirmed.map((vo) => {
              const n = changeCount(vo);
              return (
                <li key={vo.id} className="flex items-center justify-between gap-2 px-4 py-3">
                  <span>
                    <span className="block font-semibold">
                      {vendorOf(vo)?.name} → {propName(vo)}
                    </span>
                    <span className="text-sm text-ink/60">
                      {vo.id} · {vo.boxesPacked} box{vo.boxesPacked === 1 ? "" : "es"} · by {vo.confirmedBy}
                    </span>
                  </span>
                  {n ? <Pill tone="coral">{n} change{n === 1 ? "" : "s"}</Pill> : <Pill tone="palm">As ordered</Pill>}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </Screen>
  );
}
