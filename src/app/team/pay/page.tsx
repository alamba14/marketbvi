"use client";
import { Photo } from "@/components/Photo";
// Order desk Pay day: month-end approvals per property, failed card charges,
// credits to decide (disputed or unanswered 48 h), weekly adjustments.
import { useState } from "react";
import { Card, Pill, Screen, Title } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay, formatTimestamp, todayISO } from "@/domain/dates";
import { reasonLabel } from "@/domain/delivery";
import { usd } from "@/domain/money";
import { daysLate, monthLabel, monthOf, payDateFor, runStatus, runStatusLabel, payWindowText, statementsFor } from "@/domain/settle";
import { paySettings } from "@/domain/settings";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { CardsOnFile } from "@/components/team/CardsOnFile";
import { BankTransfers } from "@/components/team/BankTransfers";

export default function TeamPay() {
  const session = useSession((s) => s.session)!;
  const actor = { who: `MarketBVI · ${session.userName}` };
  const now = useNow();
  const today = todayISO(now);
  const { data: all = [] } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: orders = [] } = useRepo((r) => r.listAllOrders(), []);
  const { data: runs = [] } = useRepo((r) => r.listPaymentRuns(), []);
  const { data: charges = [] } = useRepo((r) => r.listCardCharges(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const [msg, setMsg] = useState<string | null>(null);

  const propName = (id: string) => props.find((p) => p.id === id)?.name ?? id;
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;
  const months = [...new Set(all.filter((v) => v.status !== "sent" && v.status !== "removed").map((v) => `${v.propertyId}|${monthOf(v.shipment.deliveryDate)}`))];
  const runRows = months
    .map((k) => {
      const [pid, month] = k.split("|");
      const property = props.find((p) => p.id === pid);
      if (!property) return null;
      const run = runs.find((r) => r.propertyId === pid && r.month === month);
      const sts = statementsFor(property, month, vendors, all, runs.filter((r) => r.propertyId === pid && r.month !== month));
      return { property, month, run, status: runStatus(property, month, run, today), total: run ? run.total : sts.reduce((n, s) => n + s.toPay, 0) };
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.month.localeCompare(b.month));
  const failed = charges.filter((c) => c.status === "failed");
  const decide = all.flatMap((vo) =>
    vo.credits
      .filter((c) => c.status === "disputed" || (c.status === "requested" && now.getTime() - Date.parse(c.requestedAt) >= paySettings.vendorCreditAnswerHours * 3600_000))
      .map((c) => ({ vo, c })),
  );
  const adjustments = charges.filter((c) => c.kind === "adjustment");

  async function act(f: () => Promise<unknown>, ok?: string) {
    setMsg(null);
    try {
      const r = await f();
      if (ok) setMsg(typeof r === "number" ? `${ok}: ${r}` : ok);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  return (
    <Screen>
      <Title kicker="MarketBVI order desk">
        Pay day
      </Title>
      {msg && <p className="mb-3 rounded-xl bg-white px-3 py-2 text-sm font-semibold">{msg}</p>}

      <h2 className="text-xl font-bold">Month-end approvals</h2>
      <p className="mb-2 text-sm text-mist">Kitchens approve and pay vendors {payWindowText()} · call approvers not done by noon on pay day · vendors see &ldquo;late&rdquo; 3 days after.</p>
      {runRows.length === 0 && <p className="text-mist">No statements yet.</p>}
      <ul className="space-y-2">
        {runRows.map(({ property, month, run, status, total }) => {
          const late = daysLate(payDateFor(property, month), today);
          const lastOrder = orders.filter((o) => o.propertyId === property.id).sort((a, b) => b.placedAt.localeCompare(a.placedAt))[0];
          return (
            <li key={`${property.id}${month}`}>
              <Card className={status === "late" ? "shadow-[inset_4px_0_0_var(--color-coral)]" : ""}>
                <div className="flex flex-col-reverse items-start gap-1.5">
                  <div>
                    <p className="font-semibold">{property.name}</p>
                    <p className="text-sm text-mist">
                      {monthLabel(month)} · pay date {formatDay(payDateFor(property, month))} · {property.approver} (backup {property.backupApprover})
                    </p>
                  </div>
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums">{usd(total)}</span>
                    <Pill tone={status === "late" ? "coral" : status === "paid" ? "palm" : status === "open" ? "grey" : "mango"}>
                      {runStatusLabel[status]}
                      {status === "late" && ` +${late} d`}
                    </Pill>
                  </span>
                </div>
                {run && (
                  <p className="mt-1 text-sm text-mist">
                    {run.lines.filter((l) => l.receivedAt).length} of {run.lines.length} vendors marked received
                  </p>
                )}
                {(!run || !run.sentAt) && lastOrder && (
                  <button onClick={() => act(() => getRepo().logOrderEvent(lastOrder.id, `Reminder to ${property.approver} and ${property.backupApprover}: approve ${monthLabel(month)} for vendors`, actor), "Reminder sent")} className="mt-2 min-h-11 rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                    Remind approver
                  </button>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      {paySettings.collectBy === "bank_transfer" ? (
        <BankTransfers charges={charges} props={props} actor={actor} onDone={setMsg} />
      ) : (
        <CardsOnFile actor={actor} />
      )}

      {paySettings.collectBy === "card" && <h2 className="mt-8 text-xl font-bold">Failed card charges</h2>}
      {paySettings.collectBy === "bank_transfer" ? null : failed.length === 0 ? (
        <p className="mt-1 text-mist">None.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {failed.map((c) => (
            <li key={c.id}>
              <Card className="shadow-[inset_0_0_0_2px_var(--color-coral-soft)]">
                <div className="flex flex-col-reverse items-start gap-1.5">
                  <div>
                    <p className="font-semibold">
                      {propName(c.propertyId)} · {c.orderId ?? `week of ${c.weekOf}`}
                    </p>
                    <p className="text-sm text-mist">
                      {c.failReason} · {c.card} · {c.attempts} attempt{c.attempts === 1 ? "" : "s"} · first {c.firstFailedAt && formatTimestamp(c.firstFailedAt)}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{usd(c.amount)}</span>
                </div>
                <p className="mt-1 text-sm text-mist">Order still goes out. Approver and backup are told. New orders pause after {paySettings.pauseOrdersAfterFailedDays} days.</p>
                <button
                  onClick={() =>
                    act(async () => {
                      const r = await getRepo().retryCharge(c.id, actor);
                      setMsg(r.status === "charged" ? "Charge went through ✓" : "Still declined: call the kitchen about their card");
                    })
                  }
                  className="mt-2 min-h-11 rounded-xl bg-coral px-3 text-sm font-semibold text-white">
                  Retry now
                </button>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-xl font-bold">Credits to decide</h2>
      <p className="text-sm text-mist">Disputed by the vendor, or unanswered after {paySettings.vendorCreditAnswerHours} h. Decide from the photos. Never blocks the rest of the payment.</p>
      {decide.length === 0 ? (
        <p className="mt-1 text-mist">None.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {decide.map(({ vo, c }) => (
            <li key={c.id}>
              <Card>
                <p className="font-semibold">
                  {propName(vo.propertyId)} ← {vendorName(vo.vendorId)}: {reasonLabel[c.reason]} {c.qty} × {vo.lines.find((l) => l.id === c.lineId)?.name}
                </p>
                <p className="text-sm text-mist">
                  {usd(c.amount)} · {c.status === "disputed" ? `Disputed: ${c.disputeReason}` : "Vendor hasn't answered"}
                  {c.note && ` · kitchen: “${c.note}”`}
                </p>
                {c.photo && (
                  <Photo value={c.photo} alt="Check-in photo" className="mt-2 h-28 rounded-lg object-cover" />
                )}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button onClick={() => act(() => getRepo().decideCredit(vo.id, c.id, "approved", actor), "Credit approved")} className="min-h-11 rounded-xl bg-palm text-sm font-semibold text-white">
                    Approve credit
                  </button>
                  <button onClick={() => act(() => getRepo().decideCredit(vo.id, c.id, "rejected", actor), "No credit — vendor paid in full")} className="min-h-11 rounded-xl text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                    No credit
                  </button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-xl font-bold">Weekly adjustments</h2>
      <p className="text-sm text-mist">One refund or top-up per buyer per week (on the card, or on the bank-transfer account during the trial): service charge recalculated on what was delivered after credits. Runs every Monday.</p>
      <button onClick={() => act(async () => {
          const n = await getRepo().runAdjustments(actor, true);
          if (!n) throw new Error("Nothing to adjust yet: a week waits while it has credits still being decided or deliveries not checked in.");
          return n;
        }, "Adjustments made")} className="mt-2 min-h-11 rounded-xl px-4 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
        Run adjustments now
      </button>
      <ul className="mt-2 divide-y divide-line rounded-card bg-white">
        {adjustments.length === 0 && <li className="px-4 py-3 text-mist">None yet.</li>}
        {adjustments.map((c) => (
          <li key={c.id} className="flex justify-between gap-2 px-4 py-3 text-[15px]">
            <span>
              {propName(c.propertyId)} · week of {c.weekOf && formatDay(c.weekOf)}
              <span className="block text-sm text-mist">{c.covers?.map((x) => x.orderId).join(", ")}</span>
            </span>
            <span className="tabular-nums">{c.amount < 0 ? `− ${usd(-c.amount)}` : usd(c.amount)}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
