// Moving a shipment when the day doesn't go to plan (design B fix steps):
// a vendor can't make it → the day after; the 10:40 is missed, full or cancelled →
// the 1:30 from Road Town or the 1:00 from Trellis Bay; the barge isn't running →
// Speedy's from Trellis Bay. Only the order desk moves shipments, and never once
// the boxes have left. Pure rules — no I/O.
import { addDays, formatDay, friendlyTime, weekdayOf } from "./dates";
import { deliverySettings, plannedSailings, speedys } from "./settings";
import type { PlannedShipment, Property, VendorOrder } from "./types";

export type Move =
  | { kind: "next_day" }
  | { kind: "sailing"; to: "backupRoadTown" | "backupTrellisBay" | "lateRoadTown" }
  | { kind: "barge_to_speedys" };

const left = (vo: VendorOrder) => vo.checkpoints.some((c) => c.stage === "departed" || c.stage === "collected" || c.stage === "handed_over");

/** Why this move can't be made, or null when it can. */
export function cannotMove(vo: VendorOrder, move: Move): string | null {
  if (vo.status === "removed") return "This vendor was removed from the order";
  if (vo.status === "checked_in" || vo.status === "handed_over") return "Already delivered";
  if (left(vo)) return "The boxes have already left";
  const s = vo.shipment;
  if (move.kind === "sailing") {
    if (s.route === "barge") return "This goes by barge, not Speedy's";
    if (s.route === "vendor_delivers") return "The vendor brings this itself on Virgin Gorda, not by ferry";
    if (s.sailing === plannedSailings[move.to].sails) return "Already on that sailing";
  }
  if (move.kind === "barge_to_speedys") {
    if (s.route !== "barge") return "This doesn't go by barge";
    const boxes = vo.boxesPacked ?? s.estBoxes;
    if (boxes > deliverySettings.bargeToSpeedysMaxBoxes) return `Too big for Speedy's (${boxes} boxes, up to ${deliverySettings.bargeToSpeedysMaxBoxes}). Move it to the next barge day instead`;
  }
  return null;
}

/** The next day this shipment can travel: Monday–Saturday, or the property's next barge day. */
export function nextTravelDay(s: PlannedShipment, property: Property): string {
  let d = addDays(s.deliveryDate, 1);
  for (let i = 0; i < 14; i++) {
    const w = weekdayOf(d);
    if (w !== 0 && (s.route !== "barge" || property.bargeDays.includes(w))) return d;
    d = addDays(d, 1);
  }
  return d;
}

/** The shipment after the move, plus one plain-English line for the order's messages. */
export function moveShipment(vo: VendorOrder, move: Move, property: Property, vendorName: string): { shipment: PlannedShipment; text: string } {
  const why = cannotMove(vo, move);
  if (why) throw new Error(why);
  const s = vo.shipment;
  const gunCreek = property.deliveryPoint === "gun_creek";
  switch (move.kind) {
    case "next_day": {
      const day = nextTravelDay(s, property);
      // Back to the normal sailing on the new day.
      const shipment: PlannedShipment =
        s.route === "barge" || s.route === "vendor_delivers"
          ? { ...s, deliveryDate: day, note: null }
          : { ...s, deliveryDate: day, dropBy: speedys.normal.dropBy, sailing: speedys.normal.sails, eta: s.route === "speedys_gun_creek" ? speedys.normal.gunCreek : speedys.normal.spanishTown, note: null };
      return { shipment, text: `${vendorName} moved to ${formatDay(day)}. It arrives ${shipment.arrivesAt === "your dock" ? "at your dock" : `at ${shipment.arrivesAt}`} around ${friendlyTime(shipment.eta)}. Everything else comes as planned.` };
    }
    case "sailing": {
      const b = plannedSailings[move.to];
      const eta = s.route === "speedys_gun_creek" ? b.gunCreek : b.spanishTown;
      const fromTb = move.to === "backupTrellisBay";
      const shipment: PlannedShipment = {
        ...s,
        sailing: b.sails,
        dropBy: fromTb ? s.dropBy : b.dropBy, // Trellis Bay: a runner takes the boxes from Road Town
        eta,
        note: fromTb ? "Speedy's from Trellis Bay (runner from Road Town)" : null,
      };
      return { shipment, text: `${vendorName}: now on Speedy's ${friendlyTime(b.sails)} from ${b.from}. New arrival ${s.route === "speedys_gun_creek" ? "at Gun Creek" : "at Spanish Town"} around ${friendlyTime(eta)}.` };
    }
    case "barge_to_speedys": {
      const b = plannedSailings.backupTrellisBay;
      const shipment: PlannedShipment = {
        ...s,
        route: gunCreek ? "speedys_gun_creek" : "speedys_spanish_town",
        // The boxes are already at Trellis Bay; Speedy's sails from there.
        sailing: b.sails,
        eta: gunCreek ? b.gunCreek : b.spanishTown,
        arrivesAt: gunCreek ? "Gun Creek" : "Spanish Town ferry dock",
        note: "Barge not running: Speedy's from Trellis Bay",
      };
      return { shipment, text: `The barge isn't running. ${vendorName} goes on Speedy's ${friendlyTime(b.sails)} from Trellis Bay instead: ${gunCreek ? `boat at Gun Creek around ${friendlyTime(b.gunCreek)}, please` : `ready at Speedy's, Spanish Town around ${friendlyTime(b.spanishTown)}`}.` };
    }
  }
}
