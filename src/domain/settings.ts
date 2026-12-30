// Fee and planner settings. In production these come from the fee_settings
// table (with effective dates and per-account overrides). Never hard-code
// these numbers anywhere else.

export const feeSettings = {
  serviceRate: 0.15,
  // Founder 13/12: 15% on every order for now — no lower rate for large orders (was 12% over $3,000). Kept as a
  // setting so a large-order rate can come back without code changes.
  serviceRateLarge: 0.15 as number,
  largeOrderThreshold: 3000, // goods over this → serviceRateLarge on the whole order
  serviceMinimum: 10,
  gunCreekBase: 35,
  gunCreekIncludedBoxes: 3,
  gunCreekPerExtraBox: 8,
  speedysPerBox: 6,
  speedysPerHeavyBox: 15,
  cardFeeRate: 0 as number, // founder 8/12: card fees are covered by the service charge, not charged separately (was 0.035)
} as const;

/** Answers the chef may give to a vendor's changes. findElsewhere off (founder, 8/12): when a vendor is short or out,
 *  the app doesn't suggest other vendors' products — that adds a confirmation for another vendor. Swaps come only from
 *  the same vendor (the vendor offers them when confirming). Mutable so tests can switch it on. */
export const answerSettings: { findElsewhere: boolean } = { findElsewhere: false };

export const plannerSettings = {
  boxValue: 175, // est. boxes = goods ÷ this, before the vendor counts (everything but wine and spirits)
  bottlesPerBox: 12, // wine and spirits by the bottle, like a case (founder 28/12: $3,514 of Clase Azul was 21 boxes); a case is a box
  bargeThresholdBoxes: 8, // whole order above this on a barge day → barge vendors go on the barge
  // One standard day for every vendor (founder, 11/12), Monday to Friday, on the weekday before delivery:
  orderCutoff: "10:00", // chefs send by 10 am; the order desk passes each vendor its combined order at 10:30
  vendorConfirmBy: "13:00",
  orderDeskCallAt: "13:15", // unconfirmed vendors become "Late — call now"
  changesAnswerBy: "15:00", // no answer → the no-answer rule
  /** A vendor that confirms late (after the answer deadline) still gives the kitchen this long to answer its changes. */
  lateChangesAnswerMinutes: 60,
  chefCallAt: "14:30", // chefs with unanswered changes get a call
  /** Vendors marked lateOrders take additions until this time (same delivery), and confirm them by lateConfirmBy. */
  lateOrdersUntil: "14:00",
  lateConfirmBy: "14:30",
  lookaheadDays: 7,
} as const;

/** Vendors that deliver on Virgin Gorda themselves (Supa Valu, RTW): their usual arrival when they haven't given one. */
export const vendorOwnDelivery = { defaultEta: "13:30" } as const;

/**
 * BVI public holidays (gov.vg/bvi-public-holidays for 2026; Cabinet's approved 2027 list via bvi.org.uk, read 9/12/2026;
 * Sovereign's Birthday 11/06/2027 "to be confirmed"; Christmas 2027 not published yet). Vendors marked closedOnHolidays
 * don't deliver on these days. Add each year's list when Cabinet approves it.
 */
export const publicHolidays: Record<string, string> = {
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day",
  "2027-01-01": "New Year's Day",
  "2027-03-08": "Lavity Stoutt's Birthday",
  "2027-03-26": "Good Friday",
  "2027-03-29": "Easter Monday",
  "2027-05-17": "Whit Monday",
  "2027-06-11": "Sovereign's Birthday",
  "2027-07-05": "Virgin Islands Day",
  "2027-08-02": "Emancipation Monday",
  "2027-08-03": "Emancipation Tuesday",
  "2027-08-04": "Emancipation Wednesday",
  "2027-10-18": "Heroes and Foreparents Day",
  "2027-11-22": "Great March of 1949",
};

/**
 * Days the order desk and Speedy's don't work (founder, 13/12): no deliveries, and no ordering, confirming or
 * answering on them — the order day moves to the working day before. Add more as the founder decides.
 */
export const marketClosedDays: Record<string, string> = {
  "2026-12-25": "Christmas Day",
  "2026-12-26": "the day after Christmas",
};

export const speedys = {
  normal: { dropBy: "10:00", sails: "10:40", spanishTown: "11:15", gunCreek: "11:45" },
} as const;

/**
 * Speedy's published passenger timetable (source: BVI Tourist Board ferry schedules,
 * bvitourism.com/ferry-schedules, read 29/11/2026; "subject to change"). Cargo cut-off
 * times and freight rates still to confirm with Speedy's. Moves to the `sailings` admin
 * table (E5-2) with Supabase, so a timetable change needs no developer.
 * Days: 0 = Sunday … 6 = Saturday.
 */
export const speedysTimetable = [
  // Road Town → Spanish Town. Monday–Thursday listed; Friday has an extra 6:00 pm.
  // Friday/Saturday regular trips are not listed separately — confirm with Speedy's (brief Q6). No Sunday service.
  { from: "Road Town", to: "Spanish Town", days: [1, 2, 3, 4], times: ["07:45", "09:00", "10:40", "13:30", "16:30"] },
  { from: "Road Town", to: "Spanish Town", days: [5], times: ["18:00"], note: "Friday extra trip" },
  // Trellis Bay (Beef Island) → Spanish Town: daily.
  { from: "Trellis Bay", to: "Spanish Town", days: [0, 1, 2, 3, 4, 5, 6], times: ["06:30", "09:00", "13:00", "16:30", "18:30", "21:00"] },
  { from: "Trellis Bay", to: "Spanish Town", days: [0, 6], times: ["11:30"], note: "Weekend extra trip" },
  { from: "Trellis Bay", to: "Spanish Town", days: [0, 5, 6], times: ["23:15"], note: "Friday–Sunday late trip" },
] as const;

/** Sailings MarketBVI plans around (all exist in the published timetable above). */
export const plannedSailings = {
  normal: { from: "Road Town", sails: "10:40", dropBy: "10:00" }, // default for every Speedy's drop
  early: { from: "Road Town", sails: "09:00", dropBy: "08:30" }, // cold-sensitive orders (not yet used by the planner)
  // Backups when the 10:40 is missed, full or cancelled. Arrival times are estimates to confirm with Speedy's and the driver.
  backupRoadTown: { from: "Road Town", sails: "13:30", dropBy: "13:00", spanishTown: "14:05", gunCreek: "14:35" },
  backupTrellisBay: { from: "Trellis Bay", sails: "13:00", dropBy: "12:30", spanishTown: "13:30", gunCreek: "14:00" },
  // Last sailing of the day (founder 30/12: Gourmet Foods missed the 10:40). Times to confirm with Speedy's and the driver.
  lateRoadTown: { from: "Road Town", sails: "16:30", dropBy: "16:00", spanishTown: "17:05", gunCreek: "17:35" },
} as const;

/** The later sailings a vendor who missed the 10:40 may choose itself, the same day (30/12). */
export const vendorLaterSailings = ["backupRoadTown", "lateRoadTown"] as const;

export const barge = { dropBy: "10:00", departs: "11:00", arrives: "14:00" } as const;

export const deliverySettings = {
  problemFixHours: 4, // a box count mismatch must be sorted within 4 h
  checkInReminderHours: 2,
  autoAcceptHours: 48,
  coldCategories: ["frozen", "seafood", "meat", "dairy"] as string[],
  /** Chilled food above this at check-in is flagged (food safety: 41°F). */
  coolerMaxF: 41,
  gunCreekWaitMinutes: 30,
  /**
   * Extra delivery (founder, 2/12): the buyer pays an extra Gun Creek run / Speedy's freight only when
   * they cancel or change with less than this many hours' notice, or when it was the buyer's fault
   * (and the charge applies to the route). Moves caused by a vendor, the ferry, the barge or MarketBVI
   * are never charged — all of today's order desk moves are of that kind.
   */
  extraDeliveryNoticeHours: 12,
  /** A barge that isn't running: up to this many boxes go on Speedy's from Trellis Bay instead. */
  bargeToSpeedysMaxBoxes: 8,
};

export const paySettings = {
  /**
   * How kitchens pay MarketBVI's charges (founder 11/12): "bank_transfer" for the trial — nothing goes on a card;
   * every charge is still worked out and recorded the same way (status "owed"), and the order desk marks it paid when
   * the wire arrives. Switch to "card" when the card processor is connected.
   */
  collectBy: "bank_transfer" as "card" | "bank_transfer",
  /**
   * Trial (founder 15/12): bank details on hold. Kitchens pay vendors as they always have; the app keeps the records.
   * Off: vendors and kitchens save without a bank, statements are approved and marked paid with no bank file.
   * Turn on when banking is implemented, then add each vendor's bank in Kitchens and vendors.
   */
  bankDetailsRequired: false,
  /**
   * One pay window for every kitchen and vendor (founder 17/12): each month closes on its last day (deliveries up to
   * then), the statement opens on the 1st and vendors are paid between the 1st and the 3rd of the next month.
   */
  statementOpensDay: 1,
  payByDay: 3,
  retryFailedChargeHours: 24,
  pauseOrdersAfterFailedDays: 3, // new orders pause when a card charge has failed this long
  vendorCreditAnswerHours: 48, // after this the order desk decides from the photos
};

export type FeeSettings = typeof feeSettings;

/**
 * Text alerts (founder, 3/12: alerts are in v1). One text per thing, never twice; nothing is sent
 * between awakeTo and awakeFrom (it waits until morning, if it still matters then).
 */
/** Activity screen (founder 20/12): how people are labelled and how often the app writes a visit down. */
export const activitySettings = {
  /** Hooked: active on at least this many of the last 7 days. */
  hookedDays: 3,
  /** Gone quiet: nothing for this many days. */
  quietAfterDays: 7,
  /** Never came back: one day only, and that was more than this many days ago (newcomers are "Exploring" first). */
  newGraceDays: 3,
  /** The browser writes the same screen down at most once in this many minutes. */
  screenEveryMinutes: 30,
  /** A search with no products is written down after the words stay this long (ms) — not every letter typed. */
  searchSettleMs: 1500,
  maxSearchLength: 60,
};

export const alertSettings = {
  awakeFrom: "06:30",
  awakeTo: "21:45",
  vendorReminderBeforeMin: 60, // "confirm by 1 pm" reminder at 12 pm
  dropReminderAt: "08:30", // delivery morning: "drop at Speedy's by 10:00" to the vendors still to drop (29/12)
  vendorLateAfterMin: 5, // a vendor still not confirmed this long after 1 pm: the kitchen and the order desk are told (29/12)
  chefReminderBeforeMin: 30, // "answer by 3 pm" reminder at 2:30 pm
  freshHours: 24, // a new order / problem / credit older than this is not texted any more
  movingFreshHours: 6, // "on the way" / "at Gun Creek" texts only while it's happening
  maxPerPersonPerDay: 25, // safety cap on cost
  priceListAt: "08:00", // weekly price-list reminders go out from this time on the vendor's day (founder, 15/12)
  /** WhatsApp refused (not approved yet, number not on WhatsApp…): send the same alert by text (founder, 9/12). */
  whatsappFallbackToSms: true,
  appUrl: "https://marketbvi.vercel.app",
} as const;

/** Confirming orders. */
export const confirmSettings = {
  /** By-weight items (fish, meat by the lb): the vendor enters the real weight. Within this share of what was
   * ordered (±20%, founder 4/12) it's just invoiced at that weight; outside it the kitchen answers as a change. */
  catchWeightTolerance: 0.2,
} as const;

/** Who people call. Filled in by the founder; a call button only shows once a number is here. */
export const contactSettings = {
  /** MarketBVI order desk (calls and WhatsApp), e.g. "+12843401234". */
  orderDeskPhone: "+12843418724" as string,
  email: "alamba14@gmail.com",
} as const;

/**
 * Two-step codes (authenticator app) for money actions and admin screens.
 * OFF for now (founder, 4/12: move freely while testing). Switch back ON before real money moves:
 * every check (server: src/server/permissions.ts hasTwoStep; screens: TwoStepGate) follows this one setting.
 */
export const securitySettings = {
  twoStepRequired: false as boolean,
};

/** Automatic product sync from a vendor's own system (founder 20/12: Shopify first, a spreadsheet link for others). */
export const syncSettings = {
  /** Each morning, Tortola time, from this hour: one run per vendor per day. */
  runFrom: "05:00",
  /** A price moving more than this (up or down) waits for the vendor's OK instead of going live. */
  holdPriceChangeOver: 0.2,
  /** Shopify serves at most 250 products a page; pages read before stopping (25,000 products). */
  shopifyPageSize: 250,
  shopifyMaxPages: 100,
  /** Each web request gives up after this long. */
  fetchTimeoutMs: 15_000,
  /** Largest file read from a spreadsheet link. */
  maxBytes: 5_000_000,
};
