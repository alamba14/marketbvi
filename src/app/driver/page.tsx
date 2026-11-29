"use client";
// Contracted driver: only today's Spanish Town pickups and Gun Creek hand-overs. No prices, no money.
import { useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { CountTask } from "@/components/CountTask";
import { DayChips, deliveryDaysOf } from "@/components/DayChips";
import { Card, Screen, Title } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay, todayISO, tortolaInstant } from "@/domain/dates";
import { nextStage } from "@/domain/delivery";
import { deliverySettings, speedys } from "@/domain/settings";
import type { VendorOrder } from "@/domain/types";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function Driver() {
  const session = useSession((s) => s.session)!;
  const actor = { who: session.userName };
  const now = useNow();
  const { data: all = [] } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const gc = all.filter((v) => v.shipment.route === "speedys_gun_creek" && v.status !== "sent" && v.status !== "removed");
  const { days, first } = deliveryDaysOf(gc.map((v) => v.shipment.deliveryDate), todayISO(now));
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && days.includes(picked) ? picked : first;
  const [noBoat, setNoBoat] = useState<Record<string, boolean>>({});

  const todays = gc.filter((v) => v.shipment.deliveryDate === day);
  const vendorName = (vo: VendorOrder) => vendors.find((v) => v.id === vo.vendorId)?.name ?? "";
  const last = (vo: VendorOrder) => [...vo.checkpoints].reverse()[0]?.count ?? vo.boxesPacked ?? 0;
  const toCollect = todays.filter((v) => nextStage(v) === "collected");
  const notYetOnFerry = todays.filter((v) => nextStage(v) === "dropped" || nextStage(v) === "departed");
  const toHand = todays.filter((v) => nextStage(v) === "handed_over");
  const handProps = [...new Set(toHand.map((v) => v.propertyId))];
  const done = todays.filter((v) => !["dropped", "departed", "collected", "handed_over"].includes(nextStage(v) ?? ""));
  const late = (hhmm: string) => now >= tortolaInstant(day, hhmm);

  return (
    <Screen className="pb-10">
      <Title kicker={`${session.userName} · ${formatDay(day)}`} right={<AccountMenu />}>
        Today&rsquo;s run
      </Title>
      <DayChips days={days} value={day} onChange={setPicked} />
      {todays.length === 0 && <Card className="text-ink/65">No Gun Creek deliveries planned.</Card>}

      <h2 className="mt-2 text-xl font-bold">1 · Spanish Town ferry dock</h2>
      <CountTask
        heading={`Collect from Speedy's ${speedys.normal.sails} sailing`}
        when={late(speedys.normal.spanishTown) ? "Now" : `Arrives ~${speedys.normal.spanishTown}`}
        items={toCollect.map((vo) => ({ vo, title: `${props.find((p) => p.id === vo.propertyId)?.name}`, subtitle: `${vendorName(vo)} · ${vo.orderId}`, start: last(vo) }))}
        stage="collected"
        actor={actor}
        button="Collected — save counts"
        done={
          notYetOnFerry.length ? (
            <p className="text-ink/65">{notYetOnFerry.length} drop{notYetOnFerry.length === 1 ? "" : "s"} not on the ferry yet. They appear here when the order desk marks the ferry as left.</p>
          ) : (
            <p className="text-ink/65">Nothing left to collect.</p>
          )
        }
      />

      <h2 className="mt-6 text-xl font-bold">2 · Gun Creek hand-overs · {speedys.normal.gunCreek}</h2>
      <p className="text-sm text-ink/60">Wait up to {deliverySettings.gunCreekWaitMinutes} min for each property&rsquo;s boat. Keep cold boxes in the van cooler.</p>
      {handProps.length === 0 && <Card className="mt-3 text-ink/65">Collect at Spanish Town first.</Card>}
      {handProps.map((pid) => {
        const property = props.find((p) => p.id === pid)!;
        return (
          <CountTask
            key={pid}
            heading={property.name}
            when={late(speedys.normal.gunCreek) ? "Now" : `~${speedys.normal.gunCreek}`}
            items={toHand.filter((v) => v.propertyId === pid).map((vo) => ({ vo, title: vendorName(vo), subtitle: vo.orderId, start: last(vo) }))}
            stage="handed_over"
            actor={actor}
            needReceiver
            needPhoto
            receiverPlaceholder={`Handed to (${property.name} boat captain)`}
            button="Hand over — save counts"
            extra={
              <button
                disabled={noBoat[pid]}
                onClick={async () => {
                  await getRepo().reportNoBoat(pid, day, actor);
                  setNoBoat((s) => ({ ...s, [pid]: true }));
                }}
                className="mt-2 min-h-11 w-full rounded-xl border border-coral/40 text-sm font-semibold text-coral disabled:opacity-50"
              >
                {noBoat[pid] ? "Order desk told — keep waiting" : "No boat yet"}
              </button>
            }
          />
        );
      })}

      {done.length > 0 && <p className="mt-6 text-center text-sm text-palm">✓ {done.length} handed over today</p>}
    </Screen>
  );
}
