"use client";
// Vendor, delivery morning: drop the boxes and count them AGAIN (counter starts at 0).
import { useState } from "react";
import { getRepo, type Actor } from "@/data/repo";
import { pendingCount, ruleName } from "@/domain/answers";
import { orderDay, formatDay, friendlyTime } from "@/domain/dates";
import { boxLabel, canDrop, dropOpensAt, dropPlace, nextStage } from "@/domain/delivery";
import { plannerSettings } from "@/domain/settings";
import type { VendorOrder } from "@/domain/types";
import { BigCounter } from "../BigCounter";
import { BoxChain } from "../BoxChain";
import { PhotoInput } from "../PhotoInput";
import { Button, Card } from "../ui";


/** `rehearsal`: a test vendor's order (src/domain/rehearsal.ts) can be dropped any time after confirming, so a whole
 * trial order runs in one sitting (founder, 17/12). */
export function DropOff({ vo, actor, propertyName = "", rehearsal = false }: { vo: VendorOrder; actor: Actor; propertyName?: string; rehearsal?: boolean }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [receiver, setReceiver] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const packed = vo.boxesPacked ?? 0;
  const countNow = vo.boxesPacked == null; // confirmed with "I'll count when I pack" (29/12)
  const [heavy, setHeavy] = useState(0);
  const barge = vo.shipment.route === "barge";
  const own = vo.shipment.route === "vendor_delivers";
  const dropped = vo.checkpoints.some((c) => c.stage === "dropped");

  if (vo.status === "removed" || vo.status === "sent") return null;
  if (pendingCount(vo) > 0) {
    return (
      <Card className="mt-3 text-[15px] text-mist">
        Drop off opens once the kitchen has answered your changes (by {friendlyTime(plannerSettings.changesAnswerBy)}, then the {ruleName()} if they don&rsquo;t answer).
      </Card>
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      if (!receiver.trim()) throw new Error(own ? "Name of the boat captain or receiver who took the boxes" : barge ? "Name of the barge receiver who countersigns" : "Name of the Speedy's clerk");
      if (!photo) throw new Error("Take a photo of the boxes at the drop");
      if (count === 0) throw new Error(countNow ? "How many boxes did you pack? Count them as you hand them over." : `Count the boxes as you hand them over (you packed ${packed}).`);
      await getRepo().recordCheckpoints([{ vendorOrderId: vo.id, stage: "dropped", count, receiver, photo, ...(countNow ? { heavy: Math.min(heavy, count) } : {}) }], actor, { vendorId: vo.vendorId });
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="mt-3">
      <h2 className="text-lg font-bold">Drop off</h2>
      <p className="text-[15px]">
        <span className="font-semibold">{dropPlace(vo)}</span> by <span className="font-semibold">{friendlyTime(vo.shipment.dropBy)}</span>, {formatDay(vo.shipment.deliveryDate)}
        {vo.shipment.sailing && ` · ${friendlyTime(vo.shipment.sailing)} sailing`}
      </p>
      <p className="text-sm text-mist">
        {countNow
          ? `Count the boxes as you hand them over: that's the number packed (our estimate was ${vo.shipment.estBoxes}). Label each "${boxLabel(vo, propertyName, 1, Math.max(count, 1))}" and so on.`
          : `You packed ${packed} box${packed === 1 ? "" : "es"}. Label: ${boxLabel(vo, propertyName, 1, packed)}…`}
      </p>
      {!countNow && <BoxChain vo={vo} />}

      {vo.checkIn ? (
        <p className="mt-3 text-sm font-semibold text-palm">✓ Delivered and checked in.</p>
      ) : dropped ? (
        <p className="mt-3 text-sm font-semibold text-palm">✓ Dropped. Follow it in On the way.</p>
      ) : !open && !rehearsal && new Date() < dropOpensAt(vo) ? (
        <p className="mt-3 text-sm text-mist">
          Drop-off opens {formatDay(orderDay(vo.shipment.deliveryDate))} at {friendlyTime(plannerSettings.orderCutoff)}, for {formatDay(vo.shipment.deliveryDate)}.
        </p>
      ) : !open ? (
        <Button full className="mt-4" disabled={!canDrop(vo)} onClick={() => setOpen(true)}>
          {own ? "Mark as delivered" : "Mark as dropped"}
        </Button>
      ) : (
        <div className="mt-4 space-y-4">
          <div>
            <p className="mb-2 font-semibold">{countNow ? "Count the boxes as you hand them over" : "Count the boxes again as you hand them over"}</p>
            <BigCounter value={count} onChange={setCount} expected={countNow ? undefined : packed} />
            {!countNow && count !== packed && count > 0 && <p className="mt-1 text-sm text-coral">That&rsquo;s not {packed}. You can still save — the order desk will check it with you.</p>}
            {countNow && (vo.shipment.route === "speedys_gun_creek" || vo.shipment.route === "speedys_spanish_town") && (
              <div className="mt-3">
                <p className="mb-2 font-semibold">
                  Of which heavy <span className="block text-sm font-normal text-mist">Fish boxes and very big boxes (not drinks)</span>
                </p>
                <BigCounter value={Math.min(heavy, count)} onChange={(h) => setHeavy(Math.min(h, count))} label="heavy" />
              </div>
            )}
          </div>
          <input
            value={receiver}
            onChange={(e) => setReceiver(e.target.value)}
            placeholder={own ? "Boat captain or receiver's name" : barge ? "Barge receiver's name" : "Speedy's clerk's name"}
            className="h-12 w-full rounded-[14px] bg-sea px-3.5 outline-mango text-[16px] outline-none outline-mango"
          />
          <PhotoInput value={photo} onChange={setPhoto} label="Photo of the boxes" />
          {error && <p className="text-sm font-semibold text-coral">{error}</p>}
          <Button full disabled={saving || nextStage(vo) !== "dropped"} onClick={save}>
            {saving ? "Saving…" : `Save: ${count} box${count === 1 ? "" : "es"} ${own ? "delivered" : "dropped"}`}
          </Button>
        </div>
      )}
    </Card>
  );
}
