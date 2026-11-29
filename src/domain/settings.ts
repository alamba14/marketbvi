// Fee and planner settings. In production these come from the fee_settings
// table (with effective dates and per-account overrides). Never hard-code
// these numbers anywhere else.

export const feeSettings = {
  serviceRate: 0.15,
  serviceRateLarge: 0.12,
  largeOrderThreshold: 3000, // goods over this → serviceRateLarge on the whole order
  serviceMinimum: 10,
  gunCreekBase: 35,
  gunCreekIncludedBoxes: 3,
  gunCreekPerExtraBox: 8,
  speedysPerBox: 6,
  speedysPerHeavyBox: 15,
  cardFeeRate: 0.035,
} as const;

export const plannerSettings = {
  boxValue: 175, // est. boxes = goods ÷ this, before the vendor counts
  bargeThresholdBoxes: 8, // whole order above this on a barge day → barge vendors go on the barge
  orderCutoff: "18:00", // evening before delivery
  vendorConfirmBy: "20:00",
  orderDeskCallAt: "20:15", // unconfirmed vendors become "Late — call now"
  changesAnswerBy: "21:30",
  chefCallAt: "21:00", // chefs with unanswered changes get a call
  lookaheadDays: 7,
} as const;

export const speedys = {
  normal: { dropBy: "10:00", sails: "10:40", spanishTown: "11:15", gunCreek: "11:45" },
} as const;

export const barge = { dropBy: "10:00", departs: "11:00", arrives: "14:00" } as const;

export const deliverySettings = {
  problemFixHours: 4, // a box count mismatch must be sorted within 4 h
  checkInReminderHours: 2,
  autoAcceptHours: 48,
  coldCategories: ["frozen", "seafood", "meat", "dairy"] as string[],
  gunCreekWaitMinutes: 30,
};

export const paySettings = {
  retryFailedChargeHours: 24,
  pauseOrdersAfterFailedDays: 3, // new orders pause when a card charge has failed this long
  vendorCreditAnswerHours: 48, // after this the order desk decides from the photos
};

export type FeeSettings = typeof feeSettings;
