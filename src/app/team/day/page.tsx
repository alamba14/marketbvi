"use client";
// Order desk, delivery day: morning drops → departures (counts + ETAs) → driver → kitchen check-ins.
import { qtyUnit } from "@/domain/words";
import Link from "next/link";
import { useState } from "react";
import { BoxChain } from "@/components/BoxChain";
import { CountTask } from "@/components/CountTask";
import { DayChips, deliveryDaysOf } from "@/components/DayChips";
import { Card, Pill, Screen, Title } from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay, friendlyTime, formatTime, todayISO, tortolaInstant } from "@/domain/dates";
import { arrivedAt, checkInReminderDue, dropPlace, etaMessage, nextStage } from "@/domain/delivery";
import { barge, speedys, plannerSettings } from "@/domain/settings";
import type { VendorOrder } from "@/domain/types";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function TeamDay() {
  const session = useSession((s) => s.session)!;
  const actor = { who: `MarketBVI · ${session.userName}` };
  const now = useNow();
  const { data: all = [] } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const live = all.filter((v) => v.status !== "sent" && v.status !== "removed");
  const { days, first } = deliveryDaysOf(live.map((v) => v.shipment.deliveryDate), todayISO(now));
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && days.includes(picked) ? picked : first;
  const [copied, setCopied] = useState<string | null>(null);

  const todays = live.filter((v) => v.shipment.deliveryDate === day);
  const vendorName = (vo: VendorOrder) => vendors.find((v) => v.id === vo.vendorId)?.name ?? "";
  const propName = (vo: VendorOrder) => props.find((p) => p.id === vo.propertyId)?.name ?? "";
  const vendorPhone = (vo: VendorOrder) => vendors.find((v) => v.id === vo.vendorId)?.phone ?? "";
  const late = (hhmm: string) => now >= tortolaInstant(day, hhmm);

  const toDrop = todays.filter((v) => nextStage(v) === "dropped");
  const speedysToLeave = todays.filter((v) => v.shipment.route !== "barge" && nextStage(v) === "departed");
  const sailingKey = (v: VendorOrder) => `${v.shipment.sailing ?? speedys.normal.sails}|${v.shipment.dropPoint}`;
  const sailings = [...new Set(speedysToLeave.map(sailingKey))].sort();
  const bargesToLeave = todays.filter((v) => v.shipment.route === "barge" && nextStage(v) === "departed");
  const bargeProps = [...new Set(bargesToLeave.map((v) => v.propertyId))];
  const departed = todays.filter((v) => v.checkpoints.some((c) => c.stage === "departed"));
  const etaGroups = [...new Set(departed.map((v) => `${v.propertyId}|${v.shipment.route === "barge" ? "barge" : "speedys"}`))];
  const driverOpen = todays.filter((v) => nextStage(v) === "collected" || nextStage(v) === "handed_over");
  const toCheckIn = todays.filter((v) => nextStage(v) === "checked_in" && arrivedAt(v));
  const lastCount = (v: VendorOrder) => [...v.checkpoints].reverse()[0]?.count ?? v.boxesPacked ?? v.shipment.estBoxes;

  return (
    <Screen>
      <Title kicker="MarketBVI order desk">
        Delivery day
      </Title>
      <DayChips days={days} value={day} onChange={setPicked} />
      {todays.length === 0 ? (
        <Card className="text-mist">No confirmed deliveries yet. Vendors confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} the weekday before.</Card>
      ) : (
        <p className="-mt-1 mb-2 text-mist">
          {formatDay(day)} · {todays.length} vendor drop{todays.length === 1 ? "" : "s"} for {new Set(todays.map((v) => v.propertyId)).size} propert{new Set(todays.map((v) => v.propertyId)).size === 1 ? "y" : "ies"}
        </p>
      )}

      {/* 1. Morning drops */}
      {toDrop.length > 0 && (
        <>
          <h2 className="mt-5 text-xl font-bold">Morning drops · by {friendlyTime(speedys.normal.dropBy)}</h2>
          <ul className="mt-2 space-y-2">
            {toDrop.map((vo) => (
              <li key={vo.id}>
                <Card className={late(vo.shipment.dropBy) ? "shadow-[inset_4px_0_0_var(--color-coral)]" : ""}>
                  <div className="flex flex-col-reverse items-start gap-1.5">
                    <div>
                      <p className="font-semibold">
                        {vendorName(vo)} → {propName(vo)}
                      </p>
                      <p className="text-sm text-mist">
                        {dropPlace(vo)} · {vo.boxesPacked == null ? `about ${qtyUnit(vo.shipment.estBoxes, "box")}, counted at the drop` : `${qtyUnit(vo.boxesPacked, "box")} packed`}
                      </p>
                    </div>
                    {late(vo.shipment.dropBy) ? <Pill tone="coral">Late, was due {friendlyTime(vo.shipment.dropBy)}</Pill> : <Pill>Waiting</Pill>}
                  </div>
                  {vendorPhone(vo) && (
                    <a href={`tel:${vendorPhone(vo).replace(/\s/g, "")}`} className="mt-2 inline-flex min-h-11 items-center rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                      Call {vendorName(vo)}
                    </a>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* Vendor dropped but didn't tap: one card per vendor and drop point, logged on the vendor's behalf. */}
      {[...new Set(toDrop.map((v) => `${v.vendorId}|${v.shipment.dropPoint}`))].map((k) => {
        const [vendorId, dropPoint] = k.split("|");
        const xs = toDrop.filter((v) => v.vendorId === vendorId && v.shipment.dropPoint === dropPoint);
        const vname = vendorName(xs[0]);
        const where = dropPoint === "trellis_bay_barge" ? "Trellis Bay" : "Speedy's, Road Town";
        return (
          <CountTask
            key={k}
            heading={`${vname} dropped at ${where} but didn't tap? Record it`}
            when="Order desk"
            items={xs.map((vo) => ({ vo, title: propName(vo), subtitle: `${vo.orderId} · confirm the count with the vendor or the dock`, start: vo.boxesPacked ?? 0 }))}
            stage="dropped"
            actor={{ ...actor, onBehalfOf: vname }}
            needReceiver
            receiverPlaceholder={dropPoint === "trellis_bay_barge" ? "Barge receiver's name" : "Speedy's clerk's name"}
            button="Mark dropped — save counts"
          />
        );
      })}

      {/* 2. Departures */}
      {(speedysToLeave.length > 0 || bargesToLeave.length > 0) && <h2 className="mt-6 text-xl font-bold">Departures</h2>}
      {/* One card per Speedy's sailing and departure point (a shipment moved to the 1 pm from Trellis Bay is its own card). */}
      {sailings.map((k) => {
        const [sails, from] = k.split("|");
        const where = from === "trellis_bay_barge" ? "Trellis Bay" : "Road Town";
        return (
          <CountTask
            key={k}
            heading={`Speedy's ${friendlyTime(sails)} sailing, ${where}`}
            when={late(sails) ? `Was due ${friendlyTime(sails)}` : `Sails ${friendlyTime(sails)}`}
            tone={late(sails) ? "coral" : "mango"}
            items={speedysToLeave.filter((v) => sailingKey(v) === k).map((vo) => ({ vo, title: `${vendorName(vo)} → ${propName(vo)}`, subtitle: vo.orderId, start: lastCount(vo) }))}
            stage="departed"
            actor={actor}
            button="Ferry left — save counts and send ETAs"
          />
        );
      })}
      {bargeProps.map((pid) => (
        <CountTask
          key={pid}
          heading={`Barge to ${props.find((p) => p.id === pid)?.name}, Trellis Bay`}
          when={`Leaves ~${barge.departs}`}
          items={bargesToLeave.filter((v) => v.propertyId === pid).map((vo) => ({ vo, title: vendorName(vo), subtitle: vo.orderId, start: lastCount(vo) }))}
          stage="departed"
          actor={actor}
          button="Barge left — save counts and send ETA"
        />
      ))}

      {/* 3. ETAs for boat captains */}
      {etaGroups.length > 0 && (
        <>
          <h2 className="mt-6 text-xl font-bold">ETAs sent</h2>
          <p className="text-sm text-mist">Posted to each order. Copy for the property&rsquo;s boat captain on WhatsApp (SMS comes with go-live).</p>
          {etaGroups.map((k) => {
            const [pid, kind] = k.split("|");
            const vos = departed.filter((v) => v.propertyId === pid && (kind === "barge") === (v.shipment.route === "barge"));
            const text = etaMessage(props.find((p) => p.id === pid)?.name ?? "", vos);
            return (
              <Card key={k} className="mt-2">
                <p className="text-[15px]">{text}</p>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(text).catch(() => {});
                    setCopied(k);
                  }}
                  className="mt-2 min-h-11 rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]"
                >
                  {copied === k ? "✓ Copied" : "Copy for WhatsApp"}
                </button>
              </Card>
            );
          })}
        </>
      )}

      {/* 4. Driver */}
      {driverOpen.length > 0 && (
        <>
          <h2 className="mt-6 text-xl font-bold">Driver · Spanish Town {friendlyTime(speedys.normal.spanishTown)} → Gun Creek {friendlyTime(speedys.normal.gunCreek)}</h2>
          <Card className="mt-2">
            <ul className="divide-y divide-line">
              {driverOpen.map((vo) => (
                <li key={vo.id} className="py-2">
                  <p className="font-semibold">
                    {vendorName(vo)} → {propName(vo)} <span className="text-sm font-normal text-mist">· next: {nextStage(vo) === "collected" ? "collect at Spanish Town" : "hand over at Gun Creek"}</span>
                  </p>
                  <BoxChain vo={vo} compact />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-mist">The driver records these on the driver screen.</p>
          </Card>
        </>
      )}

      {/* 5. Kitchen check-ins */}
      {toCheckIn.length > 0 && (
        <>
          <h2 className="mt-6 text-xl font-bold">Kitchens to check in</h2>
          {toCheckIn.map((vo) => {
            const due = checkInReminderDue(vo, now);
            return (
              <Card key={vo.id} className={due ? "mt-2 shadow-[inset_4px_0_0_var(--color-coral)]" : "mt-2"}>
                <div className="flex flex-col-reverse items-start gap-1.5">
                  <div>
                    <p className="font-semibold">
                      {propName(vo)} · {vendorName(vo)}
                    </p>
                    <p className="text-sm text-mist">Arrived {formatTime(arrivedAt(vo)!)}. Accepted automatically after 48 h.</p>
                  </div>
                  {due ? <Pill tone="coral">2 h passed</Pill> : <Pill>Waiting</Pill>}
                </div>
                <button onClick={() => getRepo().logOrderEvent(vo.orderId, `Reminder: please check in ${vendorName(vo)}'s delivery`, actor)} className="mt-2 min-h-11 rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                  Remind the kitchen
                </button>
              </Card>
            );
          })}
        </>
      )}

      {todays.length > 0 && (
        <p className="mt-8 text-center text-sm text-mist">
          Count off anywhere? It&rsquo;s in <Link href="/team/problems" className="font-semibold text-palm">Problems</Link>.
        </p>
      )}
    </Screen>
  );
}
