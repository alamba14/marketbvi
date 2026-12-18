"use client";
import { poNumber } from "@/domain/po";
import { Icon } from "@/components/Icon";
// Vendor Payments: what each buyer owes this month, remittance advice when they pay, one tap "Received".
import { useState } from "react";
import Link from "next/link";
import { Card, Empty, Pill, Screen, SectionLabel, Title } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay, formatTimestamp, todayISO } from "@/domain/dates";
import { usd } from "@/domain/money";
import { paySettings } from "@/domain/settings";
import { daysLate, monthLabel, monthOf, payDateFor, payWindowText, remittanceText, runStatus, statementFor } from "@/domain/settle";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { creditAnswerBy } from "@/domain/delivery";

export default function Payments() {
  const session = useSession((s) => s.session)!;
  const vendorId = session.vendorId!;
  const today = todayISO(useNow());
  const { data: vos = [] } = useRepo((r) => r.listVendorOrders(vendorId), [vendorId]);
  const { data: runs = [] } = useRepo((r) => r.listPaymentRunsForVendor(vendorId), [vendorId]);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const [error, setError] = useState<string | null>(null);
  const vendor = vendors.find((v) => v.id === vendorId);

  // Open statements: per buyer and month not yet in a run.
  const keys = [...new Set(vos.filter((v) => v.status !== "sent" && v.status !== "removed").map((v) => `${v.propertyId}|${monthOf(v.shipment.deliveryDate)}`))];
  const open = keys
    .map((k) => {
      const [pid, month] = k.split("|");
      const property = props.find((p) => p.id === pid);
      if (!property || runs.some((r) => r.propertyId === pid && r.month === month)) return null;
      return { property, month, st: statementFor(property, vendorId, month, vos, runs) };
    })
    .filter((x) => x !== null);

  const dueTotal = open.reduce((n, x) => n + x.st.toPay, 0);
  const creditVos = vos.filter((v) => v.credits.some((c) => c.status === "requested" && Date.now() <= Date.parse(creditAnswerBy(c))));
  const nextPay = open.map((x) => payDateFor(x.property, x.month)).sort()[0];

  return (
    <Screen>
      <Title
        size="money"
        kicker={nextPay ? `Coming on pay day, ${formatDay(nextPay)}` : "Coming on pay day"}
        sub={`Each month closes on its last day; kitchens pay you ${payWindowText()}. Your invoices in full, less any credits. MarketBVI takes no commission.`}
      >
        {dueTotal > 0 ? usd(dueTotal) : "Nothing due yet"}
      </Title>

      {creditVos.length > 0 && (
        <>
          <SectionLabel>Credit requests</SectionLabel>
          {creditVos.map((vo) => {
            const cs = vo.credits.filter((c) => c.status === "requested");
            return (
              <Link key={vo.id} href={`/vendor/orders/${vo.id}`} className="my-2.5 block rounded-card bg-white p-4">
                <div className="flex justify-between gap-2.5">
                  <b>
                    {props.find((p) => p.id === vo.propertyId)?.name}
                    <span className="block text-[13.5px] font-normal text-mist">
                      PO {poNumber(vo)} · delivered {formatDay(vo.shipment.deliveryDate)}
                    </span>
                  </b>
                  <span className="tabular">{usd(cs.reduce((n, c) => n + c.amount, 0))}</span>
                </div>
                <p className="mt-1 text-[14.5px] text-mist">
                  {cs.map((c) => `${c.qty} × ${vo.lines.find((l) => l.id === c.lineId)?.name}`).join(", ")}. Answer by {formatTimestamp(creditAnswerBy(cs[0]))}.
                </p>
                <span className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-palm px-3.5 text-[14.5px] font-semibold text-white">Approve or dispute</span>
              </Link>
            );
          })}
        </>
      )}

      <SectionLabel>Coming on pay day</SectionLabel>
      {open.length === 0 ? (
        <p className="text-mist">Nothing open. Orders join once the kitchen checks them in.</p>
      ) : (
        <ul className="rounded-card bg-white px-4">
          {open.map(({ property, month, st }) => (
            <li key={`${property.id}${month}`} className="flex items-center gap-2.5 border-b border-line py-3.5 last:border-b-0">
              <span className="flex-1">
                {property.name.replace("Rosewood ", "")}
                <em className="block text-[13.5px] text-mist not-italic">
                  {monthLabel(month)}, {st.invoices.length} invoice{st.invoices.length === 1 ? "" : "s"}, pays {formatDay(payDateFor(property, month))}
                  {st.credits > 0 && `, ${usd(st.credits)} credit taken off`}
                  {st.waiting.length > 0 && `, ${st.waiting.length} more on the way`}
                </em>
                {st.held > 0 && <em className="block text-[13.5px] text-coral not-italic">{usd(st.held)} held while a credit is decided</em>}
              </span>
              <b className="tabular">{usd(st.toPay)}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[13.5px] text-mist">Each kitchen pays you directly, 100% of every invoice less any credit you approved. MarketBVI never holds your money. When it arrives, tap Received.</p>

      <SectionLabel>Paid</SectionLabel>
      {runs.length === 0 && <Empty title="No payments yet" icon={<Icon name="pay" size={26} />}>When a kitchen pays you for a month, you see what it paid for here.</Empty>}
      <ul className="space-y-2">
        {runs.map((r) => {
          const property = props.find((p) => p.id === r.propertyId);
          const line = r.lines[0];
          const status = property ? runStatus(property, r.month, r, today) : "approved";
          const late = !r.sentAt && daysLate(r.payDate, today) >= 3;
          return (
            <li key={r.id}>
              <Card className={late ? "shadow-[inset_4px_0_0_var(--color-coral)]" : ""}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{property?.name}</p>
                    <p className="text-sm text-mist">
                      {monthLabel(r.month)} · pay date {formatDay(r.payDate)}
                    </p>
                  </div>
                  <span className="text-right">
                    <span className="block font-display text-xl font-bold tabular-nums">{usd(line.total)}</span>
                    {line.receivedAt ? <Pill tone="palm">Received</Pill> : late ? <Pill tone="coral">Late</Pill> : r.sentAt ? <Pill tone="mango">{paySettings.bankDetailsRequired ? "Sent by the bank" : "Paid by the kitchen"}</Pill> : <Pill>Approved — {status === "approved" ? "coming" : status}</Pill>}
                  </span>
                </div>
                {r.sentAt && property && vendor && <pre className="mt-2 rounded-xl bg-sea px-3 py-2.5 font-sans text-[13.5px] whitespace-pre-wrap">{remittanceText(r, line, property, vendor, (id) => vos.find((v) => v.id === id)?.poNumber)}</pre>}
                {r.sentAt && !line.receivedAt && (
                  <button
                    onClick={async () => {
                      setError(null);
                      try {
                        await getRepo().markReceived(vendorId, r.id, { who: session.userName });
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Something went wrong");
                      }
                    }}
                    className="mt-2 min-h-11 w-full rounded-xl bg-palm text-sm font-semibold text-white"
                  >
                    Received {usd(line.total)}
                  </button>
                )}
                {line.receivedAt && <p className="mt-1 text-sm text-palm">✓ Received · {line.receivedBy} · {formatTimestamp(line.receivedAt)}</p>}
              </Card>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-sm font-semibold text-coral">{error}</p>}
    </Screen>
  );
}
