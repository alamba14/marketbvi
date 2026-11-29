"use client";
// Buyer Pay: what is owed to whom this month, one approval for the bank file,
// and every MarketBVI card charge and refund. Goods money never goes through MarketBVI.
import { useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { Button, Card, Empty, Pill, Row, Screen, Title, cx } from "@/components/ui";
import { demoCards } from "@/data/mock/cardProcessor";
import { getRepo } from "@/data/repo";
import { formatDay, formatTimestamp, todayISO } from "@/domain/dates";
import { usd } from "@/domain/money";
import { bankFileCsv, monthLabel, monthOf, payDateFor, previewDateFor, runStatus, runStatusLabel, statementsFor } from "@/domain/settle";
import type { CardCharge } from "@/domain/types";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Pay() {
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const actor = { who: session.userName };
  const now = useNow();
  const today = todayISO(now);
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: full = [] } = useRepo(
    async (r) => Promise.all((await r.listOrders(propertyId)).map((o) => r.getOrder(propertyId, o.id))).then((xs) => xs.flatMap((x) => (x ? x.vendorOrders : []))),
    [propertyId],
  );
  const { data: runs = [] } = useRepo((r) => r.listPaymentRuns(propertyId), [propertyId]);
  const { data: charges = [] } = useRepo((r) => r.listCardCharges(propertyId), [propertyId]);
  const { data: card } = useRepo((r) => r.getCard(propertyId), [propertyId]);
  const months = [...new Set([...full.map((v) => monthOf(v.shipment.deliveryDate)), ...runs.map((r) => r.month)])].sort().reverse();
  const [picked, setPicked] = useState<string | null>(null);
  const month = picked && months.includes(picked) ? picked : months[0];
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  if (!property) return null;
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;
  const run = runs.find((r) => r.month === month);
  const statements = month ? statementsFor(property, month, vendors, full, runs.filter((r) => r.month !== month)) : [];
  const toPay = statements.reduce((n, s) => n + s.toPay, 0);
  const status = month ? runStatus(property, month, run, today) : "open";
  const waiting = statements.reduce((n, s) => n + s.waiting.length, 0);

  async function act(f: () => Promise<unknown>) {
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  return (
    <Screen>
      <Title kicker={property.name} right={<AccountMenu />}>
        Pay
      </Title>

      {!month ? (
        <Empty title="Nothing to pay yet">Each vendor&rsquo;s invoices collect here through the month.</Empty>
      ) : (
        <>
          {months.length > 1 && (
            <div className="mb-3 flex gap-2">
              {months.map((m) => (
                <button key={m} onClick={() => setPicked(m)} className={cx("h-9 rounded-full px-4 text-sm font-semibold", m === month ? "bg-ink text-white" : "border border-line bg-white")}>
                  {monthLabel(m)}
                </button>
              ))}
            </div>
          )}

          {/* Goods: buyer → vendors by bank at month end */}
          <Card className="bg-palm text-white">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold text-white/75">To vendors for {monthLabel(month)}</p>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">{runStatusLabel[status]}</span>
            </div>
            <p className="font-display text-4xl font-bold tabular-nums">{usd(run ? run.total : toPay)}</p>
            <p className="mt-1 text-white/85">
              Paid by your bank ({property.bank}) on {formatDay(payDateFor(property, month))}. Preview from {formatDay(previewDateFor(property, month))}. Approver: {property.approver}, backup {property.backupApprover}.
            </p>
          </Card>

          <Card className="mt-3">
            <h2 className="text-lg font-bold">By vendor</h2>
            <p className="text-sm text-ink/60">Each vendor&rsquo;s invoices minus approved credits. Vendors pay no commission and receive this in full.</p>
            <ul className="mt-2 divide-y divide-line">
              {(run
                ? run.lines.map((l) => ({ vendorId: l.vendorId, toPay: l.total, held: l.held.reduce((n, h) => n + h.amount, 0), invoices: l.invoices.map((i) => ({ number: `INV-${i.vendorOrderId}`, amount: i.amount, date: "" })), credits: l.credits.reduce((n, c) => n + c.amount, 0), released: l.released.reduce((n, x) => n + x.amount, 0), receivedAt: l.receivedAt }))
                : statements.map((s) => ({ vendorId: s.vendorId, toPay: s.toPay, held: s.held, invoices: s.invoices.map((i) => ({ number: i.number, amount: i.amount, date: i.vo.shipment.deliveryDate })), credits: s.credits, released: s.releasedTotal, receivedAt: undefined as string | undefined }))
              ).map((l) => (
                <li key={l.vendorId} className="py-3">
                  <button onClick={() => setOpen(open === l.vendorId ? null : l.vendorId)} className="flex w-full items-start justify-between gap-2 text-left">
                    <span>
                      <span className="block font-semibold">{vendorName(l.vendorId)}</span>
                      <span className="text-sm text-ink/60">
                        {l.invoices.length} invoice{l.invoices.length === 1 ? "" : "s"}
                        {l.credits > 0 && ` · − ${usd(l.credits)} credits`}
                        {l.released > 0 && ` · + ${usd(l.released)} released`}
                      </span>
                      {l.held > 0 && <span className="block text-sm text-coral">{usd(l.held)} held until the disputed credit is decided</span>}
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold tabular-nums">{usd(l.toPay)}</span>
                      {l.receivedAt && <Pill tone="palm">Received</Pill>}
                    </span>
                  </button>
                  {open === l.vendorId && (
                    <ul className="mt-2 rounded-lg bg-sea px-3 py-2 text-sm">
                      {l.invoices.map((i) => (
                        <li key={i.number} className="flex justify-between py-0.5">
                          <span>
                            {i.number}
                            {i.date && ` · ${formatDay(i.date)}`}
                          </span>
                          <span className="tabular-nums">{usd(i.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            {!run && waiting > 0 && <p className="mt-1 text-sm text-ink/60">{waiting} deliver{waiting === 1 ? "y is" : "ies are"} waiting for check-in and will join once checked in (or accepted after 48 h).</p>}
          </Card>

          {error && <p className="mt-3 text-center text-sm font-semibold text-coral">{error}</p>}

          <div className="mt-3 space-y-2">
            {!run && (
              <>
                <Button full className="h-14 text-base" disabled={toPay <= 0} onClick={() => act(() => getRepo().approvePaymentRun(propertyId, month, actor))}>
                  Approve {usd(toPay)} to {statements.filter((s) => s.toPay > 0).length} vendor{statements.filter((s) => s.toPay > 0).length === 1 ? "" : "s"}
                </Button>
                {today < previewDateFor(property, month) && toPay > 0 && <p className="text-center text-xs text-ink/55">Usually approved from {formatDay(previewDateFor(property, month))}. Approving now closes {monthLabel(month)} for these invoices.</p>}
              </>
            )}
            {run && (
              <>
                <Button variant="secondary" full onClick={() => download(`${run.id}.csv`, bankFileCsv(run, property, vendors))}>
                  Download bank file (CSV)
                </Button>
                {!run.sentAt ? (
                  <Button full className="h-14 text-base" onClick={() => act(() => getRepo().markRunSent(propertyId, run.id, actor))}>
                    I&rsquo;ve sent it to the bank
                  </Button>
                ) : (
                  <p className="text-center text-sm text-palm">
                    ✓ Approved by {run.approvedBy} · sent to the bank by {run.sentBy}, {formatTimestamp(run.sentAt)}. Vendors get a remittance advice.
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}

      {/* MarketBVI charges: the card */}
      <h2 className="mt-8 mb-2 text-xl font-bold">MarketBVI charges</h2>
      <Card>
        <div className="flex items-center justify-between gap-2">
          <span>
            <span className="block font-semibold">{card ? `${card.brand} •••• ${card.last4}` : "No card on file"}</span>
            <span className="text-sm text-ink/60">Charged per order when vendors confirm. The card processor holds the card.</span>
          </span>
        </div>
        <div className="mt-2 flex gap-2 text-sm">
          <button onClick={() => getRepo().setCard(propertyId, demoCards.good, actor)} className="min-h-10 rounded-xl border border-line px-3 font-semibold">
            Demo: working card
          </button>
          <button onClick={() => getRepo().setCard(propertyId, demoCards.declining, actor)} className="min-h-10 rounded-xl border border-line px-3 font-semibold">
            Demo: declining card
          </button>
        </div>
      </Card>

      {charges.length === 0 ? (
        <p className="mt-3 text-ink/55">No charges yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {charges.map((c) => (
            <ChargeRow key={c.id} c={c} onRetry={() => act(() => getRepo().retryCharge(c.id, actor))} />
          ))}
        </ul>
      )}
    </Screen>
  );
}

function ChargeRow({ c, onRetry }: { c: CardCharge; onRetry: () => void }) {
  const title = c.kind === "order" ? `${c.orderId} · ${c.deliveryDate && formatDay(c.deliveryDate)}` : `Weekly adjustment · week of ${c.weekOf && formatDay(c.weekOf)}`;
  return (
    <li>
      <Card className={c.status === "failed" ? "border-coral/50" : ""}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{title}</p>
            <p className="text-sm text-ink/60">
              {c.card} · {formatTimestamp(c.lastAttemptAt)}
            </p>
          </div>
          <span className="text-right">
            <span className={cx("block font-semibold tabular-nums", c.amount < 0 && "text-palm")}>{c.amount < 0 ? `− ${usd(-c.amount)}` : usd(c.amount)}</span>
            <Pill tone={c.status === "failed" ? "coral" : c.status === "refunded" ? "palm" : "grey"}>{c.status === "failed" ? "Failed" : c.status === "refunded" ? "Refunded" : "Charged"}</Pill>
          </span>
        </div>
        <div className="mt-2 text-sm">
          <Row label={c.kind === "order" ? "Service charge" : "Service charge recalculated"} value={usd(c.service)} />
          {c.gunCreek > 0 && <Row label="Gun Creek hand-over" value={usd(c.gunCreek)} />}
          {c.freight > 0 && <Row label="Speedy's freight" value={usd(c.freight)} />}
          <Row label="Card fee 3.5%" value={usd(c.cardFee)} />
        </div>
        {c.status === "failed" && (
          <div className="mt-2">
            <p className="text-sm text-coral">
              {c.failReason}. The order still goes out. We retry every 24 h; new orders pause after 3 days.
            </p>
            <button onClick={onRetry} className="mt-2 min-h-10 rounded-xl bg-coral px-3 text-sm font-semibold text-white">
              Retry now
            </button>
          </div>
        )}
      </Card>
    </li>
  );
}
