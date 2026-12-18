"use client";
import { Icon } from "@/components/Icon";
import { serviceInfo } from "@/components/labels";
// Buyer Pay: what is owed to whom this month, one approval for the bank file,
// and every MarketBVI card charge and refund. Goods money never goes through MarketBVI.
import { useState } from "react";
import {
  Button,
  Card,
  Chevron,
  Empty,
  Pill,
  Row,
  Screen,
  SectionLabel,
  Title,
  cx,
  InfoLabel,
} from "@/components/ui";
import { finalGoods } from "@/domain/answers";
import { TwoStepGate } from "@/components/TwoStep";
import { DemoCardButtons } from "@/components/demo/DemoCardButtons";
import { activeSource } from "@/lib/supabase";
import { getRepo } from "@/data/repo";
import { addDays, formatDay, formatTimestamp, todayISO } from "@/domain/dates";
import { usd } from "@/domain/money";
import {
  bankFileCsv,
  monthLabel,
  monthOf,
  payDateFor,
  previewDateFor,
  runStatus,
  runStatusLabel,
  statementsFor,
} from "@/domain/settle";
import type { CardCharge } from "@/domain/types";
import { paySettings } from "@/domain/settings";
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
  const { data: property } = useRepo(
    (r) => r.getProperty(propertyId),
    [propertyId],
  );
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: full = [] } = useRepo(
    async (r) => (await r.listOrdersFull(propertyId)).flatMap((x) => x.vendorOrders),
    [propertyId],
  );
  const { data: runs = [] } = useRepo(
    (r) => r.listPaymentRuns(propertyId),
    [propertyId],
  );
  const { data: charges = [] } = useRepo(
    (r) => r.listCardCharges(propertyId),
    [propertyId],
  );
  const { data: card } = useRepo((r) => r.getCard(propertyId), [propertyId]);
  const months = [
    ...new Set([
      ...full.map((v) => monthOf(v.shipment.deliveryDate)),
      ...runs.map((r) => r.month),
    ]),
  ]
    .sort()
    .reverse();
  const [picked, setPicked] = useState<string | null>(null);
  // Open on the month that needs the approver (preview, pay day, late, approved but not sent), oldest first;
  // otherwise the latest month.
  const needsAction = [...months].reverse().find((m) => {
    if (!property) return false;
    const st = runStatus(property, m, runs.find((r) => r.month === m), today);
    return st === "preview" || st === "due" || st === "late" || st === "approved";
  });
  const month = picked && months.includes(picked) ? picked : needsAction ?? months[0];
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  if (!property) return null;
  const vendorName = (id: string) =>
    vendors.find((v) => v.id === id)?.name ?? id;
  const run = runs.find((r) => r.month === month);
  const statements = month
    ? statementsFor(
        property,
        month,
        vendors,
        full,
        runs.filter((r) => r.month !== month),
      )
    : [];
  const toPay = statements.reduce((n, s) => n + s.toPay, 0);
  // Vendors owed money with no bank details: the bank can't pay them, so approval waits for MarketBVI to add them.
  const bankFile = paySettings.bankDetailsRequired; // trial (15/12): vendors paid as always, no bank file
  const noBank = statements
    .filter((s) => bankFile && s.toPay > 0)
    .map((s) => vendors.find((v) => v.id === s.vendorId))
    .filter((v) => v && (!v.bankName || !v.accountMasked))
    .map((v) => v!.name);
  const status = month ? runStatus(property, month, run, today) : "open";
  const waiting = statements.reduce((n, s) => n + s.waiting.length, 0);

  async function act(f: () => Promise<unknown>) {
    setError(null);
    if (month) setPicked(month); // stay on this month after approving or sending (don't jump to the next one)
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  const coming = statements.reduce(
    (n, s) => n + s.waiting.reduce((m, v) => m + finalGoods(v), 0),
    0,
  );
  const held = statements.reduce((n, s) => n + s.held, 0);
  const total = (run ? run.total : toPay) + coming;
  const pay = month ? payDateFor(property, month) : today;
  const preview = month ? previewDateFor(property, month) : today;
  const stage = run
    ? run.sentAt
      ? 3
      : 2
    : today >= pay
      ? 1
      : today >= preview
        ? 1
        : 0;
  const track: [string, string][] = [
    ["Month closes", addDays(preview, -1)],
    ["Statement ready", preview],
    [bankFile ? "Your bank pays" : "You pay by", pay],
  ];
  const hist = runs
    .filter((r) => r.month !== month)
    .sort((x, y) => y.month.localeCompare(x.month));
  const nVend = statements.filter((st) => st.toPay > 0).length;
  const lines = run
    ? run.lines.map((l) => ({
        vendorId: l.vendorId,
        toPay: l.total,
        held: l.held.reduce((n, h) => n + h.amount, 0),
        invoices: l.invoices.map((i) => ({
          number: `INV-${i.vendorOrderId}`,
          amount: i.amount,
          date: "",
        })),
        credits: l.credits.reduce((n, c) => n + c.amount, 0),
        released: l.released.reduce((n, x) => n + x.amount, 0),
        receivedAt: l.receivedAt,
      }))
    : statements.map((st) => ({
        vendorId: st.vendorId,
        toPay: st.toPay,
        held: st.held,
        invoices: st.invoices.map((i) => ({
          number: i.number,
          amount: i.amount,
          date: i.vo.shipment.deliveryDate,
        })),
        credits: st.credits,
        released: st.releasedTotal,
        receivedAt: undefined as string | undefined,
      }));
  const byTransfer = paySettings.collectBy === "bank_transfer"; // trial: no card charges (founder 11/12)
  const owed = charges.filter((c) => c.status === "owed").reduce((n, c) => n + c.amount, 0);
  const cardThisMonth = charges
    .filter(
      (c) =>
        c.status !== "failed" && c.status !== "pending" &&
        (c.deliveryDate ?? c.weekOf ?? "").startsWith(month ?? ""),
    )
    .reduce((n, c) => n + c.amount, 0);

  return (
    <Screen>
      {!month ? (
        <>
          <Title>Pay</Title>
          <Empty title="Nothing to pay yet" icon={<Icon name="pay" size={26} />}>
            Each vendor&rsquo;s invoices collect here through the month.
          </Empty>
        </>
      ) : (
        <>
          <Title
            size="money"
            kicker={run?.sentAt ? (bankFile ? "Sent to the bank" : "Paid") : "Still to settle"}
            sub={run?.sentAt ? "waiting for the vendors to confirm they received it" : "to the vendors, after approved credits; credits still being decided are held"}
          >
            {usd(total)}
          </Title>
          <ul className="mt-1 mb-[18px]">
            {[
              [
                "bg-palm",
                run?.sentAt ? (bankFile ? "Sent to the bank" : "Paid") : run ? "Approved" : "Next pay day",
                run?.sentAt ? "waiting for the vendors to confirm" : run ? (bankFile ? "send it to the bank" : "pay each vendor, then tap We\u2019ve paid the vendors") : today < preview ? "checked in so far this month" : "checked in, ready to approve",
                run ? run.total : toPay,
              ],
              [
                "bg-mango",
                "On the way",
                `${waiting} deliver${waiting === 1 ? "y" : "ies"}, added after check-in`,
                coming,
              ],
              ...(held
                ? [
                    [
                      "bg-coral",
                      "On hold",
                      "credit being decided, within 48 h",
                      held,
                    ] as const,
                  ]
                : []),
            ].map(([dot, t, e, v]) => (
              <li
                key={t as string}
                className="flex items-center gap-3 border-b border-line py-2.5"
              >
                <span
                  className={cx(
                    "h-2.5 w-2.5 shrink-0 rounded-full",
                    dot as string,
                  )}
                />
                <span className="flex-1">
                  {t}
                  <em className="block text-[13.5px] text-mist not-italic">
                    {e}
                  </em>
                </span>
                <b className="font-semibold tabular">{usd(v as number)}</b>
              </li>
            ))}
          </ul>

          {months.length > 1 && (
            <div className="no-scrollbar mb-3 flex gap-2 overflow-x-auto">
              {months.map((m) => (
                <button
                  key={m}
                  onClick={() => setPicked(m)}
                  className={cx(
                    "min-h-11 shrink-0 rounded-full px-3.5 text-[14.5px] font-medium",
                    m === month ? "bg-ink text-white" : "bg-white",
                  )}
                >
                  {monthLabel(m)}
                </button>
              ))}
            </div>
          )}

          <section className="rounded-[24px] bg-white px-[18px] pt-[18px] pb-3">
            <div className="flex items-baseline justify-between gap-2.5">
              <h2 className="text-[21px] font-bold">{monthLabel(month)}</h2>
              <span className="text-[14.5px] text-mist">
                {runStatusLabel[status]}
              </span>
            </div>
            <ol className="mt-3.5 mb-1.5 flex gap-1.5">
              {track.map(([t, d], i) => (
                <li
                  key={t}
                  className={cx(
                    "flex-1 border-t-4 pt-[7px] text-[13px] text-mist",
                    i < stage
                      ? "border-palm"
                      : i === stage
                        ? "border-mango"
                        : "border-line",
                  )}
                >
                  <b className="block text-[13.5px] font-semibold text-ink">
                    {t}
                  </b>
                  {formatDay(d).replace(/^(\w{3})\w*/, "$1")}
                </li>
              ))}
            </ol>
            <ul className="mt-2">
              {lines.filter((l) => l.invoices.length > 0 || l.toPay !== 0 || l.held > 0).map((l) => (
                <li key={l.vendorId} className="border-b border-line">
                  <button
                    onClick={() =>
                      setOpen(open === l.vendorId ? null : l.vendorId)
                    }
                    aria-expanded={open === l.vendorId}
                    className="flex min-h-14 w-full items-center gap-2.5 py-3 text-left"
                  >
                    <span className="flex-1">
                      {vendorName(l.vendorId)}
                      <em className="block text-[13px] text-mist not-italic">
                        {l.invoices.length} invoice
                        {l.invoices.length === 1 ? "" : "s"}
                        {l.credits > 0 &&
                          `, ${usd(l.credits)} credit taken off`}
                        {l.released > 0 && `, ${usd(l.released)} released`}
                        {l.held > 0 && `, ${usd(l.held)} held back`}
                      </em>
                    </span>
                    {l.receivedAt && <Pill tone="palm">Received</Pill>}
                    <b className="tabular">{usd(l.toPay)}</b>
                  </button>
                  {open === l.vendorId && (
                    <ul className="mb-3 mr-7 border-t border-dashed border-line pb-1">
                      {l.invoices.map((i) => (
                        <li
                          key={i.number}
                          className="flex gap-2 pt-2 text-[14px]"
                        >
                          <span className="flex-1">
                            {i.number}
                            {i.date && (
                              <span className="text-mist">
                                , {formatDay(i.date)}
                              </span>
                            )}
                          </span>
                          <b className="font-semibold tabular">
                            {usd(i.amount)}
                          </b>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
              <li className="flex items-center gap-2.5 py-3">
                <span className="flex-1">
                  MarketBVI charges
                  <em className="block text-[13px] text-mist not-italic">
                    {byTransfer ? "bank transfer" : "already on your card, per order"}
                  </em>
                </span>
                <b className="font-semibold text-mist tabular">
                  {usd(cardThisMonth)}
                </b>
              </li>
            </ul>
            {error && (
              <p className="mt-2 text-center text-[14px] font-semibold text-coral">
                {error}
              </p>
            )}
            {run?.sentAt ? (
              <p className="mt-3 text-center text-[14px] text-palm">
                ✓ Approved by {run.approvedBy}, {bankFile ? "sent to the bank" : "marked paid"} by {run.sentBy}
                , {formatTimestamp(run.sentAt)}.{bankFile ? " Vendors get a remittance advice." : ""}
              </p>
            ) : toPay <= 0 && !run ? (
              <p className="mt-3 text-center text-[13.5px] text-mist">
                Nothing to approve for this month yet.
              </p>
            ) : !run && today < preview ? (
              <p className="mt-3 text-center text-[14px] text-mist">
                You can approve from {formatDay(preview)}, when the month&rsquo;s
                deliveries and credits are final. We&rsquo;ll text you.
              </p>
            ) : (
              <TwoStepGate what={run ? "send the payment" : "approve payments"}>
                {!run ? (
                  <>
                    {noBank.length > 0 && (
                      <p className="mb-2 rounded-xl bg-coral-soft px-3 py-2 text-[14px] font-semibold text-coral">
                        {noBank.join(", ")} {noBank.length === 1 ? "has" : "have"} no bank details yet. MarketBVI is adding them; you can approve once they&rsquo;re in.
                      </p>
                    )}
                    <Button
                      size="big"
                      disabled={toPay <= 0 || noBank.length > 0}
                      onClick={() =>
                        act(() =>
                          getRepo().approvePaymentRun(propertyId, month, actor),
                        )
                      }
                    >
                      Approve {usd(toPay)} to {nVend} vendor
                      {nVend === 1 ? "" : "s"}
                    </Button>
                    <p className="text-center text-[13.5px] text-mist">
                      {today > pay ? `Pay day was ${formatDay(pay)}: approve now.` : `Approve by noon ${formatDay(pay)}.`}
                      {bankFile ? ` Your bank${property.bank ? ` (${property.bank})` : ""} sends each vendor its amount.` : " Then pay each vendor as you usually do."}
                      {property.approver && ` Approver ${property.approver}`}
                      {property.approver && property.backupApprover && `, backup ${property.backupApprover}`}
                      {property.approver && "."}
                      {today < preview &&
                        toPay > 0 &&
                        ` Usually approved from ${formatDay(preview)}.`}
                    </p>
                  </>
                ) : (
                  <>
                    {bankFile && <Button
                      variant="secondary"
                      full
                      className="mt-3"
                      onClick={() =>
                        download(
                          `${run.id}.csv`,
                          bankFileCsv(run, property, vendors),
                        )
                      }
                    >
                      Download bank file (CSV)
                    </Button>}
                    <Button
                      size="big"
                      onClick={() =>
                        act(() =>
                          getRepo().markRunSent(propertyId, run.id, actor),
                        )
                      }
                    >
                      {bankFile ? <>I&rsquo;ve sent it to the bank</> : "We\u2019ve paid the vendors"}
                    </Button>
                  </>
                )}
              </TwoStepGate>
            )}
          </section>
        </>
      )}

      <SectionLabel>History</SectionLabel>
      {hist.length ? (
        <ul className="rounded-card bg-white px-3.5">
          {hist.map((r) => {
            const nrec = r.lines.filter((l) => l.receivedAt).length;
            const allRec = nrec === r.lines.length;
            const o = open === r.id;
            return (
              <li key={r.id} className="border-b border-line last:border-b-0">
                <button
                  onClick={() => setOpen(o ? null : r.id)}
                  aria-expanded={o}
                  className="flex min-h-14 w-full items-center gap-2.5 py-3.5 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2.5">
                      <b className="font-display text-[16.5px] font-bold">
                        {monthLabel(r.month)}
                      </b>
                      <b className="tabular">{usd(r.total)}</b>
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                      <Pill
                        tone={allRec ? "palm" : r.sentAt ? "mango" : "grey"}
                      >
                        {allRec
                          ? "Paid"
                          : r.sentAt
                            ? `Sent, ${nrec} of ${r.lines.length} vendors confirmed`
                            : "Bank sending"}
                      </Pill>
                      <small className="text-[12.5px] text-mist">
                        {r.lines.length} vendors, approved by {r.approvedBy}
                      </small>
                    </span>
                  </span>
                  <Chevron down={o} />
                </button>
                {o && (
                  <ul className="mr-7 border-t border-dashed border-line pb-3.5">
                    {r.lines.map((l) => (
                      <li
                        key={l.vendorId}
                        className="flex gap-2 pt-2 text-[14px]"
                      >
                        <span className="flex-1">{vendorName(l.vendorId)}</span>
                        <span
                          className={l.receivedAt ? "text-palm" : "text-mist"}
                        >
                          {l.receivedAt ? "received" : "waiting for vendor"}
                        </span>
                        <b className="font-semibold tabular">{usd(l.total)}</b>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[13.5px] text-mist">
          Your past pay days will show here.
        </p>
      )}

      <SectionLabel>MarketBVI charges</SectionLabel>
      {byTransfer ? (
        <Card>
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Owed to MarketBVI</span>
            <span className="font-display text-[22px] font-bold tabular">{usd(owed)}</span>
          </div>
          <span className="text-[13.5px] text-mist">By bank transfer</span>
        </Card>
      ) : (
      <Card>
        <span className="block font-semibold">
          {card ? `${card.brand} •••• ${card.last4}` : "No card on file"}
        </span>
        <span className="text-[13.5px] text-mist">
          Charged per order when vendors confirm. The card processor holds the
          card.
        </span>
        {activeSource() === "mock" ? (
          <DemoCardButtons propertyId={propertyId} actor={actor} />
        ) : (
          <span className="mt-1 block text-[13.5px] text-mist">
            To add or change the card, call the MarketBVI order desk — online
            card entry opens when the card processor is connected.
          </span>
        )}
      </Card>
      )}
      {charges.length === 0 ? (
        <p className="mt-3 text-mist">No charges yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {charges.map((c) => (
            <ChargeRow
              key={c.id}
              c={c}
              onRetry={() => act(() => getRepo().retryCharge(c.id, actor))}
            />
          ))}
        </ul>
      )}
    </Screen>
  );
}

function ChargeRow({ c, onRetry }: { c: CardCharge; onRetry: () => void }) {
  const title =
    c.kind === "order"
      ? `${c.orderId} · ${c.deliveryDate && formatDay(c.deliveryDate)}`
      : c.kind === "transport"
        ? `${c.orderId} · extra run to Gun Creek · ${c.deliveryDate && formatDay(c.deliveryDate)}`
        : `Weekly adjustment · week of ${c.weekOf && formatDay(c.weekOf)}`;
  return (
    <li>
      <Card
        className={
          c.status === "failed"
            ? "shadow-[inset_4px_0_0_var(--color-coral)]"
            : ""
        }
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{title}</p>
            <p className="text-sm text-mist">
              {c.status === "paid"
                ? `Paid ${c.paidAt && formatDay(todayISO(new Date(c.paidAt)))} · ref ${c.paidRef}`
                : c.status === "owed"
                  ? `Bank transfer · ${formatDay(todayISO(new Date(c.lastAttemptAt)))}`
                  : `${c.card} · ${formatTimestamp(c.lastAttemptAt)}`}
            </p>
          </div>
          <span className="text-right">
            <span
              className={cx(
                "block font-semibold tabular-nums",
                c.amount < 0 && "text-palm",
              )}
            >
              {c.amount < 0 ? `− ${usd(-c.amount)}` : usd(c.amount)}
            </span>
            <Pill
              tone={
                c.status === "failed"
                  ? "coral"
                  : c.status === "refunded" || c.status === "paid"
                    ? "palm"
                    : c.status === "owed"
                      ? "mango"
                      : "grey"
              }
            >
              {c.status === "failed"
                ? "Failed"
                : c.status === "refunded"
                  ? "Refunded"
                  : c.status === "owed"
                    ? c.amount < 0 ? "Credit" : "To pay"
                    : c.status === "paid"
                      ? "Paid"
                      : "Charged"}
            </Pill>
          </span>
        </div>
        <div className="mt-2 text-sm">
          {c.kind !== "transport" && (
            <Row
              label={<InfoLabel info={serviceInfo()}>{c.kind === "order" ? "Service charge" : "Service charge recalculated"}</InfoLabel>}
              value={usd(c.service)}
            />
          )}
          {c.gunCreek > 0 && (
            <Row label="Transport" value={usd(c.gunCreek)} />
          )}
          {c.freight > 0 && (
            <Row label="Freight" value={usd(c.freight)} />
          )}
          {c.cardFee !== 0 && <Row label="Card fee" value={usd(c.cardFee)} />}
        </div>
        {c.status === "failed" && (
          <div className="mt-2">
            <p className="text-sm text-coral">
              {c.failReason}. The order still goes out. We retry every 24 h; new
              orders pause after 3 days.
            </p>
            <button
              onClick={onRetry}
              className="mt-2 min-h-11 rounded-xl bg-coral px-3 text-sm font-semibold text-white"
            >
              Retry now
            </button>
          </div>
        )}
      </Card>
    </li>
  );
}
