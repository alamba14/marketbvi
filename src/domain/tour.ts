// "How an order moves" — the walkthrough shown to pilot users from every role (founder, 5/12). One order's
// journey from the cart to pay day; each step says who does it and what *your* role does or sees there.
// Times and fees come from settings, so the tour never drifts from how the app really works. No data is read
// or written: it's a story, safe on the live app.
import { friendlyTime } from "./dates";
import { usd } from "./money";
import { deliverySettings, feeSettings, paySettings, plannerSettings, speedys } from "./settings";
import type { Role } from "./types";

export type TourPeek =
  | { kind: "text"; from: string; body: string } // a text message on the phone
  | { kind: "card"; title: string; lines: string[]; button?: string }; // a piece of an app screen

export interface TourStep {
  id: string;
  when: string;
  title: string;
  what: string;
  /** Who does it, in words. */
  who: string;
  /** Roles that act here ("Your part"); the others listed in `you` only see it happen. */
  does: Role[];
  /** What each role does or sees here. */
  you: Partial<Record<Role, string>>;
  peek: TourPeek;
}

const t = friendlyTime;
const ORDERERS: Role[] = ["chef", "bartender", "purchasing", "owner"];
const each = (roles: Role[], text: string) => Object.fromEntries(roles.map((r) => [r, text])) as Partial<Record<Role, string>>;

export const TOUR_STEPS: TourStep[] = [
  {
    id: "order",
    does: ORDERERS,
    when: `The day before, before ${t(plannerSettings.orderCutoff)}`,
    title: "The kitchen orders",
    what: "Products from every Tortola vendor go in one cart. The kitchen picks only the day; MarketBVI plans the boat and the route.",
    who: "Chef, bartender, purchasing or owner",
    you: {
      ...each(ORDERERS, `Shop, put everything in one cart, pick the day and tap Send. Orders close at ${t(plannerSettings.orderCutoff)} the evening before.`),
      receiver: "Nothing yet. You'll see the order in Orders.",
      accounts: "Nothing yet. MarketBVI's charges show on the order before it's sent.",
      vendor_admin: "Nothing yet: the kitchen is filling its cart.",
      vendor_staff: "Nothing yet: the kitchen is filling its cart.",
      order_desk: "Every order shows in To do as it comes in.",
      account_manager: "You see your kitchens' orders as they come in.",
      admin: "You see every order as it comes in.",
    },
    peek: { kind: "card", title: "Your order · Tuesday", lines: ["RiteWay · 3 items", "The French Deli · 2 items", "Arrives Tuesday at Gun Creek, around " + t(speedys.normal.gunCreek)], button: "Send order" },
  },
  {
    id: "vendor-new",
    does: [],
    when: `The day before, ${t(plannerSettings.orderCutoff)}`,
    title: "Vendors get the order",
    what: "Each vendor sees only its own part, with a number like MB-3001-RW, and gets a text.",
    who: "MarketBVI",
    you: {
      vendor_admin: "A text: “New order MB-3001-RW for Tuesday.” It's in Today.",
      vendor_staff: "The order shows in Today, ready to pack.",
      order_desk: "Each vendor's part shows as “to confirm”.",
    },
    peek: { kind: "text", from: "MarketBVI", body: `New order MB-3001-RW from Saba Rock for Tuesday. Confirm by ${t(plannerSettings.vendorConfirmBy)}.` },
  },
  {
    id: "confirm",
    does: ["vendor_admin", "vendor_staff", "order_desk"],
    when: `The day before, by ${t(plannerSettings.vendorConfirmBy)}`,
    title: "Vendors confirm",
    what: "Each vendor checks every line: as ordered, fewer, a swap, a new price or another day. By-weight items get their real weight. Then the number of boxes.",
    who: "Vendor office or packing",
    you: {
      vendor_admin: `Go through the lines, change what you must, count the boxes and tap Confirm by ${t(plannerSettings.vendorConfirmBy)}. Only the office can change a price.`,
      vendor_staff: "Pack, weigh and count the boxes, then Confirm. A price change is for your office.",
      order_desk: `A vendor not confirmed by ${t(plannerSettings.orderDeskCallAt)}: you call them.`,
      ...each(ORDERERS, "You'll see each vendor confirm. Anything changed comes to you next."),
    },
    peek: { kind: "card", title: "MB-3001-RW · Saba Rock", lines: ["Limes · 2 cases ✓", "Mahi mahi · ordered 3 lb, weighed 3.4 lb", "Boxes: 2"], button: "Confirm" },
  },
  {
    id: "answer",
    does: [...ORDERERS, "order_desk"],
    when: `The day before, by ${t(plannerSettings.changesAnswerBy)}`,
    title: "The kitchen answers changes",
    what: `Every change is known the night before. The kitchen accepts or declines each one. No answer by ${t(plannerSettings.changesAnswerBy)}: available items go, swaps and price rises are declined.`,
    who: "Chef, bartender, purchasing or owner",
    you: {
      ...each(ORDERERS, `A text if a vendor changed something. Open the order, tap Accept or Decline on each change, by ${t(plannerSettings.changesAnswerBy)}.`),
      receiver: "You see the changes; someone who orders answers them.",
      accounts: "MarketBVI's charges go on the card once every vendor has confirmed.",
      vendor_admin: "You see the kitchen's answers before you pack in the morning.",
      vendor_staff: "You see what the kitchen accepted before you pack.",
      order_desk: `Unanswered at ${t(plannerSettings.chefCallAt)}: you call the kitchen.`,
    },
    peek: { kind: "card", title: "RiteWay changed 1 item", lines: ["Large eggs: out, swap for Medium eggs?"], button: "Accept" },
  },
  {
    id: "drop",
    does: ["vendor_admin", "vendor_staff", "order_desk"],
    when: `Delivery day, by ${t(speedys.normal.dropBy)}`,
    title: "Vendors drop the boxes",
    what: "Each vendor takes its boxes to Speedy's in Road Town (or the Trellis Bay barge), counts them with the clerk and takes a photo.",
    who: "Vendor office or packing",
    you: {
      vendor_admin: "Drop at Speedy's, then tap Dropped: boxes, clerk's name, photo of the receipt.",
      vendor_staff: "Drop at Speedy's, then tap Dropped: boxes, clerk's name, photo of the receipt.",
      order_desk: `Not dropped by ${t(speedys.normal.dropBy)}: call the vendor, or move them to the next sailing.`,
    },
    peek: { kind: "card", title: "Drop at Speedy's, Road Town", lines: ["RiteWay · 2 boxes", "Clerk: Maria", "Photo ✓"], button: "Dropped" },
  },
  {
    id: "ferry",
    does: ["order_desk"],
    when: `Delivery day, ${t(speedys.normal.sails)}`,
    title: "On the ferry",
    what: "Speedy's sails. Every box is counted against Speedy's receipt; any difference goes to the order desk on its own.",
    who: "Speedy's, checked by the order desk",
    you: {
      ...each([...ORDERERS, "receiver"], `A text: “Your boxes are on the way, at Gun Creek around ${t(speedys.normal.gunCreek)}.”`),
      order_desk: "Count each drop against Speedy's receipt. A different number becomes a problem to sort.",
      driver: "A text in the morning with your run: what to collect and who to hand it to.",
    },
    peek: { kind: "text", from: "MarketBVI", body: `Your Tuesday boxes are on Speedy's ${t(speedys.normal.sails)}. At Gun Creek around ${t(speedys.normal.gunCreek)}.` },
  },
  {
    id: "handover",
    does: ["driver"],
    when: `Delivery day, ${t(speedys.normal.gunCreek)}`,
    title: "Hand-over at Gun Creek",
    what: `The driver collects the boxes and hands them to each property's boat at Gun Creek, counting them together. Valley kitchens collect their own at Spanish Town. One Gun Creek fee per trip: ${usd(feeSettings.gunCreekBase)} up to ${feeSettings.gunCreekIncludedBoxes} boxes.`,
    who: "Driver",
    you: {
      driver: `Collect, then at Gun Creek count with the boat and tap Handed over. No boat after ${deliverySettings.gunCreekWaitMinutes} min: tap No boat yet, or call the boat.`,
      receiver: "Your boat takes the boxes from the driver and counts them.",
      ...each(ORDERERS, "A text: “Your boxes are at Gun Creek, taken by your boat.”"),
      order_desk: "A count that doesn't match, or no boat: it comes to you.",
    },
    peek: { kind: "card", title: "Gun Creek · Saba Rock", lines: ["4 boxes from 2 vendors", "Boat: call 340 1234"], button: "Handed over" },
  },
  {
    id: "checkin",
    does: ["receiver", ...ORDERERS],
    when: "Delivery day, when it arrives",
    title: "Check in",
    what: `The kitchen checks each vendor's delivery: the box count, the cooler (above ${deliverySettings.coolerMaxF}°F is flagged) and line by line. A problem gets a photo and becomes a credit request. Works with no signal too.`,
    who: "Receiving (or anyone at the kitchen)",
    you: {
      receiver: "Open the order, tap Check in: count boxes, cooler temperature, mark any problem with a photo, your name. No signal? It sends later.",
      ...each(ORDERERS, "Anyone at the kitchen can check in. Problems become credit requests to the vendor."),
      vendor_admin: "You see “checked in” and any credit asked for.",
      vendor_staff: "You see the order checked in.",
      order_desk: "Not checked in after a couple of hours: a reminder goes out.",
    },
    peek: { kind: "card", title: "Check in · RiteWay", lines: ["Boxes: 2 ✓", "Cooler: 38°F ✓", "Limes: 1 case poor quality 📷"], button: "Check in" },
  },
  {
    id: "credit",
    does: ["vendor_admin", "order_desk"],
    when: `Within ${paySettings.vendorCreditAnswerHours} hours`,
    title: "Credits",
    what: `The vendor approves or disputes each credit within ${paySettings.vendorCreditAnswerHours} hours. After that, the order desk decides from the photos.`,
    who: "Vendor office, then the order desk",
    you: {
      vendor_admin: `Approve or dispute each credit within ${paySettings.vendorCreditAnswerHours} hours.`,
      vendor_staff: "Your office answers credits.",
      order_desk: "Disputed or unanswered credits: you decide from the photos.",
      ...each([...ORDERERS, "receiver", "accounts"], "You see the credit approved, disputed or decided."),
    },
    peek: { kind: "card", title: "Credit asked · $24.00", lines: ["Limes, 1 case · Poor quality", "Photo from Saba Rock"], button: "Approve" },
  },
  {
    id: "payday",
    does: ["accounts", "purchasing", "owner", "vendor_admin"],
    when: "Month end",
    title: "Pay day",
    what: "One statement per kitchen: what was delivered, minus credits, per vendor. The kitchen's approver approves it, downloads the bank file and sends it to their bank. Each vendor marks it received. MarketBVI never holds the goods money.",
    who: "Accounts, purchasing or owner, then each vendor",
    you: {
      accounts: "Check the statement, Approve, download the bank file, send it to your bank, tap Sent.",
      purchasing: "If you're the approver: check the statement, Approve, download the bank file, tap Sent.",
      owner: "If you're the approver: check the statement, Approve, download the bank file, tap Sent.",
      vendor_admin: "See what each kitchen pays you, invoice by invoice, and tap Received when it lands.",
      chef: "Nothing to do: your accounts person pays the vendors.",
      bartender: "Nothing to do: your accounts person pays the vendors.",
      account_manager: "You follow each kitchen's pay day.",
    },
    peek: { kind: "card", title: "November · Saba Rock", lines: ["RiteWay $208.00", "The French Deli $290.00", "Steakation $228.00"], button: "Approve" },
  },
];

/** The tour for one role: every step, marked as theirs or not. */
export function tourFor(role: Role) {
  return TOUR_STEPS.map((s) => ({ ...s, mine: s.does.includes(role), yours: s.you[role] ?? null }));
}
