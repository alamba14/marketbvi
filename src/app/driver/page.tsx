"use client";
import { plannedSailings } from "@/domain/settings";
import { TourLink } from "@/components/TourLink";
import { ContactUs } from "@/components/ContactUs";
// Contracted driver: the day's Spanish Town pickups and Gun Creek hand-overs. No prices, no money.
import { useMemo, useState } from "react";
import { CountTask } from "@/components/CountTask";
import { Photo } from "@/components/Photo";
import { DayChips, deliveryDaysOf } from "@/components/DayChips";
import { Card, Pill, Screen, Title } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay, friendlyTime, todayISO, tortolaInstant } from "@/domain/dates";
import { nextStage } from "@/domain/delivery";
import { contactSettings, deliverySettings, speedys } from "@/domain/settings";
import type { Product, VendorOrder } from "@/domain/types";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { useCountsOutbox } from "@/state/offlineCheckIn";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function Driver() {
  const session = useSession((s) => s.session)!;
  const actor = { who: session.userName };
  const now = useNow();
  const { data: all = [] } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: products = [] } = useRepo((r) => r.listProducts(""), []);
  const live = all.filter((v) => v.status !== "sent" && v.status !== "removed");
  const gc = live.filter((v) => v.shipment.route === "speedys_gun_creek");
  const today = todayISO(now);
  const { days, first } = deliveryDaysOf(gc.map((v) => v.shipment.deliveryDate), today);
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && days.includes(picked) ? picked : first;
  // "No boat yet" stays told after a reload (kept on this phone for the day); the server never adds it twice.
  const noBoatKey = (pid: string) => `mbvi:noboat:${pid}:${day}`;
  const [noBoat, setNoBoat] = useState<Record<string, "told" | "nosignal">>({});
  const told = (pid: string) => noBoat[pid] === "told" || (typeof window !== "undefined" && localStorage.getItem(noBoatKey(pid)) === "1");
  // Gun Creek counts that were off, per property, to show once its card is done.
  const [off, setOff] = useState<Record<string, number>>({});
  // Counts saved on the phone with no signal: not shown as still to do (the banner says they're waiting).
  const outbox = useCountsOutbox((s) => s.items); // stable reference: never build a new array inside a zustand selector
  const waitingIds = useMemo(() => new Set(outbox.filter((i) => !i.failed).flatMap((i) => i.entries.map((e) => e.vendorOrderId))), [outbox]);

  const propName = (id: string) => props.find((p) => p.id === id)?.name ?? id;
  const byProperty = (a: VendorOrder, b: VendorOrder) => propName(a.propertyId).localeCompare(propName(b.propertyId));
  const todays = gc.filter((v) => v.shipment.deliveryDate === day).sort(byProperty);
  const vendorName = (vo: VendorOrder) => vendors.find((v) => v.id === vo.vendorId)?.name ?? "";
  // Counted when packing (29/12): until the drop, the planner's estimate ("about"), never "0 boxes".
  const uncounted = (vo: VendorOrder) => vo.boxesPacked == null && vo.checkpoints.length === 0;
  const last = (vo: VendorOrder) => [...vo.checkpoints].reverse()[0]?.count ?? vo.boxesPacked ?? vo.shipment.estBoxes;
  const cold = (vo: VendorOrder) => vo.lines.some((l) => deliverySettings.coldCategories.includes(products.find((p: Product) => p.id === l.productId)?.category ?? ""));
  const late = (hhmm: string) => now >= tortolaInstant(day, hhmm);
  // One run per sailing (rehearsal 02/01): when a vendor missed the 10:40 and chose the 1:30, the 10:40 boxes
  // still have their own run; before, the whole day's screen switched to the 1:30's times.
  const runOf = (sailing: string | null) =>
    [plannedSailings.backupRoadTown, plannedSailings.backupTrellisBay, plannedSailings.lateRoadTown].find((b) => sailing === b.sails) ?? speedys.normal;
  const sailings = [...new Set(todays.map((v) => runOf(v.shipment.sailing).sails))].sort();
  const handed = todays.filter((v) => !["dropped", "departed", "collected", "handed_over"].includes(nextStage(v) ?? ""));
  const totals = (vos: VendorOrder[]) =>
    [...new Set(vos.map((v) => v.propertyId))]
      .map((pid) => {
        const mine = vos.filter((v) => v.propertyId === pid);
        return `${propName(pid)} ${mine.some(uncounted) ? "about " : ""}${plural(mine.reduce((n, v) => n + last(v), 0), "box", "boxes")}`;
      })
      .join(" · ");

  return (
    <Screen className="pb-10">
      <Title kicker={session.userName}>{day === today ? "Today’s run" : `Run for ${formatDay(day)}`}</Title>
      <DayChips days={days} value={day} onChange={setPicked} />
      {todays.length === 0 && <Card className="text-mist">No Gun Creek deliveries planned.</Card>}
      {todays.length > 0 && (
        <p className="-mt-1 mb-1 text-[14.5px] text-mist">
          Speedy&rsquo;s {sailings.map((x) => friendlyTime(x)).join(" and ")} sailing{sailings.length > 1 ? "s" : ""} · {totals(todays)}
        </p>
      )}

      {todays.length > 0 &&
        sailings.map((sails, ri) => {
          const run = runOf(sails);
          const mine = todays.filter((v) => runOf(v.shipment.sailing).sails === sails);
          // Collect once the boxes are at Speedy's (the ferry is on its way); collecting also marks the ferry as left.
          const toCollect = mine.filter((v) => (nextStage(v) === "departed" || nextStage(v) === "collected") && !waitingIds.has(v.id));
          const notDropped = mine.filter((v) => nextStage(v) === "dropped");
          const toHand = mine.filter((v) => nextStage(v) === "handed_over" && !waitingIds.has(v.id));
          const handProps = [...new Set(toHand.map((v) => v.propertyId))];
          const handedHere = mine.filter((v) => !["dropped", "departed", "collected", "handed_over"].includes(nextStage(v) ?? ""));
          // Valley properties collect their own boxes at Spanish Town: leave them on the dock. Only while the driver
          // still has Gun Creek boxes to collect there (once collected, they've left Spanish Town).
          const leave = toCollect.length
            ? live.filter((v) => v.shipment.deliveryDate === day && v.shipment.route === "speedys_spanish_town" && !v.checkIn && runOf(v.shipment.sailing).sails === sails)
            : [];
          if (sailings.length > 1 && handedHere.length === mine.length) return null; // this run is done: only in "Done" below
          return (
      <section key={sails}>
      {sailings.length > 1 && <h2 className={`${ri ? "mt-8" : "mt-2"} text-[22px] font-bold`}>{friendlyTime(sails)} run</h2>}
      <h2 className="mt-2 text-xl font-bold">1 · Spanish Town ferry dock</h2>
      <CountTask
        heading={`Collect from Speedy's ${friendlyTime(run.sails)} sailing`}
        when={late(run.spanishTown) ? "Now" : `Arrives ~${friendlyTime(run.spanishTown)}`}
        items={toCollect.map((vo) => ({ vo, title: `${propName(vo.propertyId)}${cold(vo) ? " · cold" : ""}`, subtitle: `${vendorName(vo)} · ${vo.orderId}`, start: last(vo) }))}
        stage="collected"
        actor={actor}
        button="Collected — save counts"
        done={toHand.length || handedHere.length ? <p className="text-mist">Nothing left to collect.</p> : undefined}
      />
      {notDropped.length > 0 && (
        <Card className="mt-3">
          <p className="font-semibold">Not at Speedy&rsquo;s yet</p>
          <p className="text-[14px] text-mist">Vendors drop by {friendlyTime(run.dropBy)}. Coming today:</p>
          <ul className="mt-1 text-[14.5px]">
            {notDropped.map((v) => (
              <li key={v.id}>
                {propName(v.propertyId)} · {vendorName(v)} · {uncounted(v) ? `about ${plural(v.shipment.estBoxes, "box", "boxes")} (counted at the drop)` : plural(v.boxesPacked ?? 0, "box", "boxes")}
                {cold(v) ? " · cold" : ""}
                {v.packPhoto && (
                  <details className="mt-1">
                    <summary className="min-h-11 cursor-pointer font-semibold text-palm">Photo of the packed boxes</summary>
                    <Photo value={v.packPhoto} alt={`${vendorName(v)}: the packed boxes`} className="mt-1 h-40 w-full rounded-xl object-cover" />
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {leave.length > 0 && handedHere.length < mine.length && (
        <Card className="mt-3 shadow-[inset_4px_0_0_var(--color-mango)]">
          <p className="font-semibold">Leave at Spanish Town</p>
          <p className="text-[14.5px] text-mist">These properties collect their own boxes at the dock — don&rsquo;t take them: {totals(leave)}.</p>
        </Card>
      )}

      <h2 className="mt-6 text-xl font-bold">2 · Gun Creek hand-overs · {friendlyTime(run.gunCreek)}</h2>
      <p className="text-sm text-mist">
        Wait up to {deliverySettings.gunCreekWaitMinutes} min for each property&rsquo;s boat. Keep boxes marked cold in the van cooler. If no boat comes, tap &ldquo;No boat yet&rdquo;: the order desk calls the property and tells you what to do.
      </p>
      {handProps.length === 0 && (toCollect.length > 0 || notDropped.length > 0) && <Card className="mt-3 text-mist">Collect at Spanish Town first.</Card>}
      {handProps.map((pid) => {
        // Never crash the run while the list of properties is still loading: fall back to the id.
        const property: { name: string; phone?: string } = props.find((p) => p.id === pid) ?? { name: propName(pid) };
        return (
          <CountTask
            key={`${sails}-${pid}`}
            heading={`${property.name} · ${totals(toHand.filter((v) => v.propertyId === pid)).replace(`${property.name} `, "")}`}
            when={late(run.gunCreek) ? "Now" : `~${friendlyTime(run.gunCreek)}`}
            items={toHand.filter((v) => v.propertyId === pid).map((vo) => ({ vo, title: `${vendorName(vo)}${cold(vo) ? " · cold" : ""}`, subtitle: vo.orderId, start: last(vo) }))}
            stage="handed_over"
            actor={actor}
            needReceiver
            needPhoto
            receiverPlaceholder={`Handed to (${property.name} boat captain)`}
            button="Hand over — save counts"
            onSaved={(m) => setOff((s) => ({ ...s, [pid]: m }))}
            extra={
              <div className="mt-2 flex flex-wrap gap-2">
                {property.phone && (
                  <a href={`tel:${property.phone}`} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                    Call {property.name}&rsquo;s boat
                  </a>
                )}
                <button
                  disabled={told(pid)}
                  onClick={async () => {
                    try {
                      await getRepo().reportNoBoat(pid, day, actor);
                      localStorage.setItem(noBoatKey(pid), "1");
                      setNoBoat((s) => ({ ...s, [pid]: "told" }));
                    } catch {
                      setNoBoat((s) => ({ ...s, [pid]: "nosignal" }));
                    }
                  }}
                  className="min-h-11 flex-1 rounded-xl px-3 text-[14.5px] font-semibold text-coral shadow-[inset_0_0_0_1.5px_var(--color-coral)] disabled:opacity-50"
                >
                  {told(pid) ? "Order desk told — keep waiting" : "No boat yet"}
                </button>
                {noBoat[pid] === "nosignal" && <p className="w-full text-[14px] font-semibold text-coral">No signal: call the order desk to say there&rsquo;s no boat.</p>}
              </div>
            }
          />
        );
      })}
      </section>
          );
        })}

      {handed.length > 0 && (
        <Card className="mt-6">
          <p className="font-semibold text-palm">
            <Pill tone="palm">Done</Pill> {handed.length === todays.length ? "All handed over. " : ""}
            {totals(handed)}
          </p>
          {Object.entries(off)
            .filter(([, n]) => n > 0)
            .map(([pid, n]) => (
              <p key={pid} className="mt-1 text-[14px] font-semibold text-coral">
                {propName(pid)}: {n} count{n === 1 ? "" : "s"} off — the order desk has been told.
              </p>
            ))}
        </Card>
      )}
      <TourLink className="mt-6" />
      <ContactUs className="mt-3" context={`${session.userName} here, the driver`} />
    </Screen>
  );
}
