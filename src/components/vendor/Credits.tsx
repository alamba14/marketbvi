"use client";
import { Photo } from "@/components/Photo";
// Vendor answers credit requests from check-in (Approve / Dispute), within 48 h.
import { useState } from "react";
import { getRepo, type Actor } from "@/data/repo";
import { formatTimestamp } from "@/domain/dates";
import { creditAnswerBy, creditStatusText, reasonLabel } from "@/domain/delivery";
import { useNow } from "@/state/useNow";
import { usd } from "@/domain/money";
import { paySettings } from "@/domain/settings";
import { monthLabel, monthOf } from "@/domain/settle";
import type { VendorOrder } from "@/domain/types";
import { Card, Pill } from "../ui";

export function Credits({
  vo,
  actor,
  canAnswer = true,
}: {
  vo: VendorOrder;
  actor: Actor;
  canAnswer?: boolean;
}) {
  const [disputing, setDisputing] = useState<string | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const now = useNow();
  const open = (c: (typeof vo.credits)[number]) => now.getTime() <= Date.parse(creditAnswerBy(c));
  if (!vo.credits.length) return null;

  async function answer(id: string, decision: "approved" | "disputed") {
    setError(null);
    try {
      await getRepo().answerCredit(
        vo.vendorId,
        vo.id,
        id,
        decision,
        actor,
        decision === "disputed" ? reason : undefined,
      );
      setDisputing(null);
      setApproving(null);
      setReason("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  return (
    <Card className="mt-3">
      <h2 className="text-lg font-bold">Credits requested</h2>
      <p className="text-sm text-mist">
        Answer within {paySettings.vendorCreditAnswerHours} h. After that the order desk decides from the photos.
      </p>
      <ul className="mt-2 divide-y divide-line">
        {vo.credits.map((c) => {
          const line = vo.lines.find((l) => l.id === c.lineId);
          return (
            <li key={c.id} className="py-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {reasonLabel[c.reason]}: {c.qty} × {line?.name}
                  </p>
                  <p className="text-sm text-mist">
                    {usd(c.amount)} · {formatTimestamp(c.requestedAt)}
                  </p>
                  {c.note && <p className="text-sm">&ldquo;{c.note}&rdquo;</p>}
                </div>
                <Pill tone={creditStatusText(c, now).tone}>{creditStatusText(c, now).text}</Pill>
              </div>
              {c.photo && (
                <Photo
                  value={c.photo}
                  alt="Photo from check-in"
                  className="mt-2 h-28 rounded-lg object-cover"
                />
              )}
              {c.status === "requested" && open(c) && (
                <p className="mt-1 text-sm font-semibold text-mango-ink">Answer by {formatTimestamp(creditAnswerBy(c))}</p>
              )}
              {c.status === "requested" && !open(c) && (
                <p className="mt-1 text-sm text-mist">The {paySettings.vendorCreditAnswerHours} hours have passed: the order desk decides from the photos.</p>
              )}
              {c.status === "requested" && open(c) && !canAnswer && (
                <p className="mt-1 text-sm text-mist">
                  Your office answers credits.
                </p>
              )}
              {c.status === "requested" && open(c) && canAnswer && disputing !== c.id && approving === c.id && (
                <div className="mt-2 rounded-xl bg-sea p-3">
                  <p className="text-[14.5px] font-semibold">Approve a {usd(c.amount)} credit? It comes off {monthLabel(monthOf(vo.shipment.deliveryDate))}&rsquo;s payment and can&rsquo;t be undone.</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button onClick={() => setApproving(null)} className="min-h-11 rounded-xl text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                      Not yet
                    </button>
                    <button onClick={() => answer(c.id, "approved")} className="min-h-11 rounded-xl bg-palm text-sm font-semibold text-white">
                      Yes, approve {usd(c.amount)}
                    </button>
                  </div>
                </div>
              )}
              {c.status === "requested" && open(c) && canAnswer && disputing !== c.id && approving !== c.id && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setApproving(c.id)}
                    className="min-h-11 rounded-xl bg-palm text-sm font-semibold text-white"
                  >
                    Approve credit
                  </button>
                  <button
                    onClick={() => setDisputing(c.id)}
                    className="min-h-11 rounded-xl text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]"
                  >
                    Dispute
                  </button>
                </div>
              )}
              {disputing === c.id && (
                <div className="mt-2 flex gap-2">
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Why?"
                    aria-label="Why you dispute this credit"
                    className="h-11 min-w-0 flex-1 rounded-[14px] bg-sea px-3.5 text-[16px] outline-mango"
                  />
                  <button onClick={() => { setDisputing(null); setReason(""); }} className="min-h-11 rounded-xl px-3 text-sm font-semibold text-palm">
                    Cancel
                  </button>
                  <button
                    onClick={() => answer(c.id, "disputed")}
                    className="min-h-11 rounded-xl bg-coral px-3 text-sm font-semibold text-white"
                  >
                    Send
                  </button>
                </div>
              )}
              {c.status === "disputed" && (
                <p className="mt-1 text-sm text-coral">
                  Disputed: {c.disputeReason}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p className="mt-2 text-sm font-semibold text-coral">{error}</p>
      )}
    </Card>
  );
}
