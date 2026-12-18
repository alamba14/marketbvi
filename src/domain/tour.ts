// "How an order moves" — the walkthrough on the real screens (founder, 5/12). One order's journey from the cart
// to pay day. Each step: a short title, one line on what happens, and what *your* role does there (if anything).
// Times and fees come from settings, so the tour never drifts from how the app works. Pure text: no data.
import { friendlyTime } from "./dates";
import { usd } from "./money";
import { payWindowText } from "./settle";
import { deliverySettings, feeSettings, paySettings, plannerSettings, speedys } from "./settings";
import type { Role } from "./types";

export interface TourStep {
  id: string;
  title: string;
  /** What happens, in one line. */
  line: string;
  /** What each role that acts here does, in one line. */
  you: Partial<Record<Role, string>>;
}

const t = friendlyTime;
const ORDERERS: Role[] = ["chef", "bartender", "purchasing", "owner"];
const each = (roles: Role[], text: string) => Object.fromEntries(roles.map((r) => [r, text])) as Partial<Record<Role, string>>;

export const TOUR_STEPS: TourStep[] = [
  {
    id: "order",
    title: "Kitchen orders",
    line: `Every vendor in one cart. Pick the day, tap Send by ${t(plannerSettings.orderCutoff)} the day before.`,
    you: each(ORDERERS, "Fill the cart, pick the day, tap Send."),
  },
  {
    id: "vendor-new",
    title: "Vendor gets it",
    line: "Each vendor sees only its part, and gets a text.",
    you: { vendor_admin: "Open the new order in Today.", vendor_staff: "Open the new order in Today." },
  },
  {
    id: "confirm",
    title: "Vendor confirms",
    line: `Check each line, weigh, count boxes, confirm by ${t(plannerSettings.vendorConfirmBy)}.`,
    you: {
      vendor_admin: "Change what you must, count the boxes, then tap Confirm.",
      vendor_staff: "Pack, weigh, count boxes, tap Confirm. Prices are for your office.",
      order_desk: `Not confirmed by ${t(plannerSettings.orderDeskCallAt)}: call the vendor.`,
    },
  },
  {
    id: "answer",
    title: "Kitchen answers changes",
    line: `Accept or decline each change by ${t(plannerSettings.changesAnswerBy)}. No surprises in the morning.`,
    you: {
      ...each(ORDERERS, "Tap Accept or Decline on each change."),
      order_desk: `Unanswered at ${t(plannerSettings.chefCallAt)}: call the kitchen.`,
    },
  },
  {
    id: "drop",
    title: "Vendor drops at Speedy's",
    line: `Boxes to Speedy's, Road Town by ${t(speedys.normal.dropBy)}. Count with the clerk, photo of the receipt.`,
    you: { vendor_admin: "Tap Mark as dropped: boxes, clerk, photo.", vendor_staff: "Tap Mark as dropped: boxes, clerk, photo." },
  },
  {
    id: "ferry",
    title: "On the ferry",
    line: `Speedy's sails at ${t(speedys.normal.sails)}. Boxes counted against Speedy's receipt.`,
    you: { order_desk: "Count each drop against the receipt." },
  },
  {
    id: "handover",
    title: "Hand-over at Gun Creek",
    line: `The driver collects at Spanish Town and hands the boxes to the property's boat around ${t(speedys.normal.gunCreek)}.`,
    you: {
      driver: `Count with the boat, tap Hand over. No boat after ${deliverySettings.gunCreekWaitMinutes} min: tap No boat yet.`,
      ...each(ORDERERS, `One Gun Creek fee per trip: ${usd(feeSettings.gunCreekBase)} up to ${feeSettings.gunCreekIncludedBoxes} boxes.`),
    },
  },
  {
    id: "checkin",
    title: "Kitchen checks in",
    line: `Count boxes, cooler (over ${deliverySettings.coolerMaxF}°F flagged), each line. A problem with a photo = a credit request.`,
    you: { receiver: "Count, take the temperature, mark problems, tap Check in.", ...each(ORDERERS, "Anyone at the kitchen can check in.") },
  },
  {
    id: "credit",
    title: "Vendor answers credits",
    line: `Approve or dispute within ${paySettings.vendorCreditAnswerHours} h. After that the order desk decides.`,
    you: { vendor_admin: "Tap Approve or Dispute.", order_desk: "Decide disputed or late credits from the photos." },
  },
  {
    id: "payday",
    title: "Pay day",
    line: `Month closes on its last day. Vendors are paid ${payWindowText()}, directly.`,
    you: {
      // Trial (15/12): no bank file while vendors' bank details are on hold; the kitchen pays as it always has.
      ...(paySettings.bankDetailsRequired
        ? {
            accounts: "Approve, download the bank file, send it to your bank.",
            purchasing: "If you're the approver: approve and send the bank file.",
            owner: "If you're the approver: approve and send the bank file.",
          }
        : {
            accounts: "Approve, pay each vendor as you usually do, tap We've paid the vendors.",
            purchasing: "If you're the approver: approve, pay the vendors, tap We've paid the vendors.",
            owner: "If you're the approver: approve, pay the vendors, tap We've paid the vendors.",
          }),
      vendor_admin: "See each payment and tap Received.",
    },
  },
];

/** The tour for one role: every step, with that role's part (null = nothing for them there). */
export function tourFor(role: Role) {
  return TOUR_STEPS.map((s) => ({ ...s, yours: s.you[role] ?? null, mine: !!s.you[role] }));
}
