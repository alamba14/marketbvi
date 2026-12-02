"use client";
// Order desk, first screen: which vendors haven't confirmed tonight.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Empty, Pill, Screen, Title, cx } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { changeCount, confirmUrgency, confirmedGoods } from "@/domain/confirm";
import { answerDeadline, answerUrgency, pendingCount } from "@/domain/answers";
import { countdown, formatDay, friendlyTime, tortolaInstant, eveningBefore } from "@/domain/dates";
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

  // Chefs with unanswered changes, one card per order.
  const byOrder = new Map<string, VendorOrder[]>();
  for (const v of all) byOrder.set(v.orderId, [...(byOrder.get(v.orderId) ?? []), v]);
  const chefRank = { rule: 0, call: 1, waiting: 2 } as const;
  const chefs = [...byOrder]
    .map(([orderId, vos]) => {
      const withPending = vos.filter((v) => pendingCount(v) > 0);
      if (!withPending.length) return null;
      const first = withPending.sort((a, b) => answerDeadline(a).getTime() - answerDeadline(b).getTime())[0];
      return { orderId, vos: withPending, pending: withPending.reduce((n, v) => n + pendingCount(v), 0), urgency: answerUrgency(first, now), deadline: answerDeadline(first), first };
    })
    .filter((x) => x !== null)
    .sort((a, b) => chefRank[a.urgency] - chefRank[b.urgency] || a.deadline.getTime() - b.deadline.getTime());

  return (
    <Screen>
      <Title kicker="MarketBVI order desk">
        Tonight
      </Title>
      <h2 className="mb-1 text-2xl font-bold">Vendor confirmations</h2>
      <p className="mb-4 text-mist">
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
        <Card className="mb-4 bg-palm text-white">
          <p className="font-display text-xl font-bold">Every vendor has confirmed</p>
        </Card>
      )}

      <ul className="space-y-3">
        {open.map((vo) => {
          const vendor = vendorOf(vo);
          const u = confirmUrgency(vo, now);
          const due = tortolaInstant(eveningBefore(vo.shipment.deliveryDate), plannerSettings.vendorConfirmBy);
          return (
            <li key={vo.id}>
              <Card className={cx(u === "late" ? "shadow-[inset_4px_0_0_var(--color-coral)]" : u === "due_now" ? "shadow-[inset_4px_0_0_var(--color-mango)]" : "shadow-[inset_4px_0_0_var(--color-line)]")}>
                <div className="flex flex-col-reverse items-start gap-1.5">
                  <div>
                    <p className="text-sm font-semibold text-mist">{vo.id}</p>
                    <p className="font-display text-xl font-bold">{vendor?.name}</p>
                    <p className="text-sm text-mist">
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
                  <span className="font-semibold">Time limit:</span> confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} {formatDay(eveningBefore(vo.shipment.deliveryDate))}.{" "}
                  <span className="text-mist">If missed: the chef doesn&rsquo;t know tonight what&rsquo;s coming.</span>
                </div>
                <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
                  <Link href={`/team/confirm/${vo.id}`} className="flex min-h-11 items-center justify-center rounded-xl bg-palm px-3 text-sm font-semibold text-white">
                    Confirmed by phone
                  </Link>
                  <a href={`tel:${vendor?.phone.replace(/\s/g, "")}`} className="flex min-h-11 items-center justify-center rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                    Call
                  </a>
                  <button
                    onClick={() => getRepo().remindVendor(vo.id, { who: session.userName })}
                    className="min-h-11 rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]"
                  >
                    Remind{vo.reminders ? ` (${vo.reminders})` : ""}
                  </button>
                </div>
                <p className="mt-1 text-xs text-mist">{vendor?.phone}</p>
              </Card>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-8 mb-1 text-2xl font-bold">Chefs answer changes</h2>
      <p className="mb-3 text-mist">
        By {friendlyTime(plannerSettings.changesAnswerBy)}. Call from {friendlyTime(plannerSettings.chefCallAt)}; at {friendlyTime(plannerSettings.changesAnswerBy)} the 9:30 rule answers whatever is left.
      </p>
      {chefs.length === 0 ? (
        <p className="text-mist">No changes waiting for a chef.</p>
      ) : (
        <ul className="space-y-3">
          {chefs.map((c) => (
            <li key={c.orderId}>
              <Card className={cx(c.urgency !== "waiting" && "shadow-[inset_4px_0_0_var(--color-coral)]")}>
                <div className="flex flex-col-reverse items-start gap-1.5">
                  <div>
                    <p className="text-sm font-semibold text-mist">{c.orderId}</p>
                    <p className="font-display text-xl font-bold">{propName(c.first)}</p>
                    <p className="text-sm text-mist">
                      {c.pending} change{c.pending === 1 ? "" : "s"} from {c.vos.map((v) => vendorOf(v)?.name).join(", ")} · for {formatDay(c.first.shipment.deliveryDate)}
                    </p>
                  </div>
                  {c.urgency === "rule" ? (
                    <Pill tone="coral">Past 9:30</Pill>
                  ) : c.urgency === "call" ? (
                    <Pill tone="coral">Call the chef</Pill>
                  ) : (
                    <Pill>Due {friendlyTime(plannerSettings.changesAnswerBy)} · {countdown(c.deadline, now)}</Pill>
                  )}
                </div>
                <div className="mt-2 rounded-lg bg-sea px-3 py-2 text-sm">
                  <span className="font-semibold">Time limit:</span> {friendlyTime(plannerSettings.changesAnswerBy)} {formatDay(eveningBefore(c.first.shipment.deliveryDate))}.{" "}
                  <span className="text-mist">If missed: the 9:30 rule — send what&rsquo;s available, decline swaps and price rises, accept a new day.</span>
                </div>
                <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                  {c.urgency === "rule" ? (
                    <button onClick={() => getRepo().applyNineThirtyRule(c.orderId, { who: session.userName })} className="min-h-11 rounded-xl bg-coral px-3 text-sm font-semibold text-white">
                      Apply the 9:30 rule
                    </button>
                  ) : (
                    <Link href={`/team/answer/${c.orderId}`} className="flex min-h-11 items-center justify-center rounded-xl bg-palm px-3 text-sm font-semibold text-white">
                      Answer with the chef
                    </Link>
                  )}
                  <button onClick={() => getRepo().remindBuyer(c.orderId, { who: session.userName })} className="min-h-11 rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                    Remind the chef
                  </button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {confirmed.length > 0 && (
        <details className="mt-6" open={open.length === 0}>
          <summary className="cursor-pointer text-lg font-bold">Confirmed ({confirmed.length})</summary>
          <ul className="mt-2 divide-y divide-line rounded-card bg-white">
            {confirmed.map((vo) => {
              const n = changeCount(vo);
              return (
                <li key={vo.id} className="flex items-center justify-between gap-2 px-4 py-3">
                  <span>
                    <span className="block font-semibold">
                      {vendorOf(vo)?.name} → {propName(vo)}
                    </span>
                    <span className="text-sm text-mist">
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
