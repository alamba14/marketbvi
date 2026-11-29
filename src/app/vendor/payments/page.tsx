"use client";
// Vendor Payments: what each buyer owes this month, remittance advice when they pay, one tap "Received".
import { useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { Card, Empty, Pill, Screen, Title } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay, formatTimestamp, todayISO } from "@/domain/dates";
import { usd } from "@/domain/money";
import { daysLate, monthLabel, monthOf, payDateFor, remittanceText, runStatus, statementFor } from "@/domain/settle";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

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
  const credits = vos.flatMap((v) => v.credits.filter((c) => c.status === "requested"));

  return (
    <Screen>
      <Title kicker={vendor?.name} right={<AccountMenu />}>
        Payments
      </Title>
      <Card className="mb-3 bg-sand/60 text-[15px]">
        <b>No commission.</b> Buyers pay you 100% of every invoice, bank to bank, on your normal terms (month end). MarketBVI never holds your money.
      </Card>
      {credits.length > 0 && <p className="mb-3 rounded-xl border border-mango/40 bg-white px-3 py-2 text-[15px] font-semibold">{credits.length} credit request{credits.length === 1 ? "" : "s"} to answer — see On the way.</p>}

      <h2 className="mb-2 text-xl font-bold">This month, by buyer</h2>
      {open.length === 0 && <p className="text-ink/55">Nothing open.</p>}
      <ul className="space-y-2">
        {open.map(({ property, month, st }) => (
          <li key={`${property.id}${month}`}>
            <Card>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{property.name}</p>
                  <p className="text-sm text-ink/60">
                    {monthLabel(month)} · {st.invoices.length} invoice{st.invoices.length === 1 ? "" : "s"} · pay date {formatDay(payDateFor(property, month))}
                  </p>
                </div>
                <p className="font-display text-xl font-bold tabular-nums">{usd(st.toPay)}</p>
              </div>
              {st.credits > 0 && <p className="text-sm text-ink/65">− {usd(st.credits)} approved credits</p>}
              {st.held > 0 && <p className="text-sm text-coral">{usd(st.held)} held while a credit is decided — paid next month if it goes your way</p>}
              {st.waiting.length > 0 && <p className="text-sm text-ink/55">{st.waiting.length} more on the way (joins when checked in)</p>}
            </Card>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 mb-2 text-xl font-bold">Payments from buyers</h2>
      {runs.length === 0 && <Empty title="No payments yet">When a buyer approves its month-end run, you see the remittance advice here.</Empty>}
      <ul className="space-y-2">
        {runs.map((r) => {
          const property = props.find((p) => p.id === r.propertyId);
          const line = r.lines[0];
          const status = property ? runStatus(property, r.month, r, today) : "approved";
          const late = !r.sentAt && daysLate(r.payDate, today) >= 3;
          return (
            <li key={r.id}>
              <Card className={late ? "border-coral/50" : ""}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{property?.name}</p>
                    <p className="text-sm text-ink/60">
                      {monthLabel(r.month)} · pay date {formatDay(r.payDate)}
                    </p>
                  </div>
                  <span className="text-right">
                    <span className="block font-display text-xl font-bold tabular-nums">{usd(line.total)}</span>
                    {line.receivedAt ? <Pill tone="palm">Received</Pill> : late ? <Pill tone="coral">Late</Pill> : r.sentAt ? <Pill tone="mango">Sent by the bank</Pill> : <Pill>Approved — {status === "approved" ? "coming" : status}</Pill>}
                  </span>
                </div>
                {r.sentAt && property && vendor && <pre className="mt-2 rounded-lg bg-sea px-3 py-2 font-sans text-sm whitespace-pre-wrap">{remittanceText(r, line, property, vendor)}</pre>}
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
