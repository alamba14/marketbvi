"use client";
import { Icon } from "@/components/Icon";
// Order desk: every box count that didn't match and every "no boat yet". Fix within 4 h.
import { useState } from "react";
import { Card, Empty, Pill, Screen, Title } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { countdown, formatTimestamp } from "@/domain/dates";
import type { Problem } from "@/domain/types";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

const steps: Record<Problem["kind"], string[]> = {
  count_off: ["Ask for a recount at the step where it changed", "Call the vendor (and Speedy's or the barge if it changed in transit)", "Missing: tell the chef, trace it, credit it", "Typo: save what really happened and mark it sorted"],
  no_boat: ["Call the property — is the boat coming?", "End of the 30 min wait: new time in 1 hour, boxes stay in the van cooler", "Still nothing: leave for collection at Speedy's, Spanish Town"],
};

export default function Problems() {
  const session = useSession((s) => s.session)!;
  const actor = { who: `MarketBVI · ${session.userName}` };
  const now = useNow();
  const { data: problems = [], loading } = useRepo((r) => r.listProblems(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: all = [] } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const [sorting, setSorting] = useState<string | null>(null);
  const [resolution, setResolution] = useState("");
  const [error, setError] = useState<string | null>(null);

  const open = problems.filter((p) => p.status === "open").sort((a, b) => a.dueBy.localeCompare(b.dueBy));
  const sorted = problems.filter((p) => p.status === "sorted");
  const vendorPhone = (p: Problem) => {
    const vo = all.find((v) => v.id === p.vendorOrderId);
    return vendors.find((v) => v.id === vo?.vendorId)?.phone;
  };

  async function sort(id: string) {
    setError(null);
    try {
      await getRepo().sortProblem(id, resolution, actor);
      setSorting(null);
      setResolution("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  return (
    <Screen>
      <Title kicker="MarketBVI order desk">
        Problems
      </Title>
      {!loading && open.length === 0 && <Empty title="No problems" icon={<Icon name="check" size={26} />}>Every box count matches.</Empty>}
      <ul className="space-y-3">
        {open.map((p) => {
          const late = now >= new Date(p.dueBy);
          const phone = vendorPhone(p);
          return (
            <li key={p.id}>
              <Card className={late ? "shadow-[inset_4px_0_0_var(--color-coral)]" : ""}>
                <div className="flex flex-col-reverse items-start gap-1.5">
                  <div>
                    <p className="text-sm font-semibold text-mist">
                      {p.orderId} · {props.find((x) => x.id === p.propertyId)?.name}
                    </p>
                    <p className="font-display text-lg leading-snug font-bold">{p.kind === "no_boat" ? "No boat at Gun Creek" : "Box count off"}</p>
                    <p className="text-[15px]">{p.text}</p>
                  </div>
                  <Pill tone={late ? "coral" : "mango"}>{late ? "Late" : `Fix ${countdown(new Date(p.dueBy), now)}`}</Pill>
                </div>
                <div className="mt-2 rounded-lg bg-sea px-3 py-2 text-sm">
                  <p className="font-semibold">Steps to fix it</p>
                  <ol className="ml-4 list-decimal">
                    {steps[p.kind].map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                </div>
                {sorting === p.id ? (
                  <div className="mt-3 flex gap-2">
                    <input value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="What happened?" className="h-11 flex-1 rounded-[14px] bg-sea px-3.5 outline-mango" />
                    <button onClick={() => sort(p.id)} className="min-h-11 rounded-xl bg-palm px-3 text-sm font-semibold text-white">
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
                    <button onClick={() => setSorting(p.id)} className="min-h-11 rounded-xl bg-palm px-3 text-sm font-semibold text-white">
                      Sorted out
                    </button>
                    {p.kind === "count_off" && (
                      <button onClick={() => getRepo().logOrderEvent(p.orderId, `Recount requested: ${p.text}`, actor)} className="min-h-11 rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                        Ask for recount
                      </button>
                    )}
                    {phone && (
                      <a href={`tel:${phone.replace(/\s/g, "")}`} className="flex min-h-11 items-center rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                        Call
                      </a>
                    )}
                  </div>
                )}
                {sorting === p.id && error && <p className="mt-1 text-sm text-coral">{error}</p>}
              </Card>
            </li>
          );
        })}
      </ul>
      {sorted.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-lg font-bold">Sorted ({sorted.length})</summary>
          <ul className="mt-2 divide-y divide-line rounded-card bg-white">
            {sorted.map((p) => (
              <li key={p.id} className="px-4 py-3 text-[15px]">
                <p className="font-semibold">{p.text}</p>
                <p className="text-sm text-mist">
                  {p.resolution} · {p.sortedBy} · {p.sortedAt && formatTimestamp(p.sortedAt)}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Screen>
  );
}
