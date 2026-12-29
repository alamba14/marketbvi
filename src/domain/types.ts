/** Who someone is for a property, a vendor or MarketBVI (memberships.role). */
export type Role =
  | "chef" | "bartender" | "purchasing" | "accounts" | "owner" | "receiver" // buyer (property)
  | "vendor_admin" | "vendor_staff" // vendor
  | "order_desk" | "account_manager" | "admin" // MarketBVI team
  | "driver";

// The data model for v1. Mirrors supabase/migrations/0001_init.sql.
// Dates are ISO yyyy-mm-dd strings in America/Tortola; timestamps are ISO UTC.

export type Area = "north_sound" | "valley";
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

/** Where a vendor can leave boxes. */
/** vendor_virgin_gorda = the vendor delivers on Virgin Gorda itself (Gun Creek, or the Valley): no ferry, no MarketBVI car. */
export type DropPoint = "speedys_road_town" | "trellis_bay_barge" | "vendor_virgin_gorda";

/** How a property receives Speedy's boxes. */
export type DeliveryPoint = "gun_creek" | "spanish_town_collect";

/** "supplies" (7/12, founder): kitchen equipment, disposables, cleaning, uniforms, in-room supplies. */
export type Category = "produce" | "meat" | "seafood" | "dairy" | "dry" | "bakery" | "beverage" | "wine_spirits" | "frozen" | "supplies";

export interface Property {
  id: string;
  name: string;
  kind: "hotel" | "restaurant" | "beach_bar" | "caterer";
  area: Area;
  deliveryPoint: DeliveryPoint;
  /** Days the property's own (or contracted) barge runs from Trellis Bay. Empty = no barge. */
  bargeDays: Weekday[];
  /** Month-end pay run: the day of the following month the property's bank pays vendors. */
  payDayOfMonth: number;
  approver: string;
  backupApprover: string;
  bank: string;
  /** Rehearsal kitchen (src/domain/rehearsal.ts): orders only from test vendors, hidden from real users. */
  test?: boolean;
  /** The property's boat / receiving phone, for the driver at Gun Creek. */
  phone?: string;
  /** Not ordering yet ("pending") or paused by MarketBVI. Absent = ordering. Deliveries in progress and pay day carry on. */
  hold?: "pending" | "paused";
  /** How this kitchen numbers its purchase orders (founder, 15/12). Absent = MarketBVI numbers (MB-3001-MF). */
  po?: PoSetup;
}

/** A kitchen's purchase-order numbering, asked once at setup. */
export interface PoSetup {
  /** "marketbvi": MB-3001-MF · "series": their prefix + running number (IKG-1042) · "chef": typed at checkout from their own system. */
  mode: "marketbvi" | "series" | "chef";
  /** Series only: e.g. "IKG-". */
  prefix: string;
  /** Series only: the first number to use (later ones count up from the highest used). */
  start: number;
}

export interface Vendor {
  id: string;
  name: string;
  short: string;
  dropPoints: DropPoint[];
  deliveryDays: Weekday[];
  /** Minimum goods value per vendor order, USD. 0 = none. */
  minimumOrder: number;
  phone: string;
  /** Shown masked only. Demo values — real details are entered at the setup visit and stored encrypted. */
  bankName: string;
  accountMasked: string;
  /** Rehearsal vendor: sells only to test kitchens, hidden from real users. */
  test?: boolean;
  /** Takes additions after the 10 am cutoff, until plannerSettings.lateOrdersUntil, on the same delivery (founder, 11/12). */
  lateOrders?: boolean;
  /** Closed on BVI public holidays: no deliveries those days. */
  closedOnHolidays?: boolean;
  /** The vendor's own customer number for each kitchen (propertyId → "BIRAS-01"), shown on every PO and order. */
  customerNumbers?: Record<string, string>;
  /** Sends a new price list every week on this day (fresh fish, market prices): reminders go out that morning (founder, 15/12). */
  priceListDay?: Weekday;
  /** Two sign-offs for every confirmation: one person confirms, a different person approves (Sea World, 20/12). */
  twoPersonConfirm?: boolean;
  /** Where the order desk sends this vendor's combined order, as it would any customer's. */
  orderEmail?: string;
  orderCc?: string[];
  /** For vendors that deliver on Virgin Gorda themselves: when they arrive ("13:30"). Absent = vendorOwnDelivery.defaultEta. */
  ownDeliveryEta?: string;
}

export interface Product {
  id: string;
  vendorId: string;
  name: string;
  sku: string;
  category: Category;
  /** e.g. "Case 40 lb", "Bottle 750 ml", "per lb" */
  pack: string;
  /** Selling unit shown on the stepper, e.g. "case", "lb", "bottle" */
  unit: string;
  price: number;
  catchWeight: boolean;
  heavy: boolean;
  availability: "in" | "low" | "out";
  /** Retail barcode (EAN/UPC), when the vendor's list has one. */
  barcode?: string;
  /** Version of the product's photo (served at /api/img/<id>?v=…); absent = show the icon. */
  photo?: string;
  /** Removed by the vendor: hidden from kitchens, kept for past orders (live app only). */
  removed?: boolean;
}

export interface CartLine {
  productId: string;
  qty: number;
}

export interface Cart {
  propertyId: string;
  deliveryDate: string | null; // yyyy-mm-dd
  lines: CartLine[];
  notes: Record<string, string>; // vendorId → note
  /** The kitchen's own PO number, typed at checkout (kitchens whose PO mode is "chef"). */
  po?: string;
}

/** vendor_delivers: the vendor brings the boxes to Gun Creek (or the Valley) itself — no freight, no Gun Creek car run. */
export type RouteKind = "speedys_gun_creek" | "speedys_spanish_town" | "barge" | "vendor_delivers";

export interface PlannedShipment {
  vendorId: string;
  /** The day it actually arrives (may differ from the asked day). */
  deliveryDate: string;
  route: RouteKind;
  dropPoint: DropPoint;
  dropBy: string; // "10:00"
  sailing: string | null; // "10:40" for Speedy's, null for barge
  eta: string; // "11:45"
  arrivesAt: string; // "Gun Creek" | "Spanish Town ferry dock" | "your dock"
  estBoxes: number;
  estHeavyBoxes: number;
  goods: number;
  /** Plain-English note when the planner moved or excluded something. */
  note: string | null;
  /** True when this vendor can't serve this property at all. */
  excluded: boolean;
  /** Excluded because this vendor's orders for the day have closed: the chef removes it or picks another day. */
  tooLate?: boolean;
}

export interface Charges {
  goods: number;
  serviceRate: number;
  serviceCharge: number;
  gunCreek: number;
  freight: number;
  subtotal: number;
  cardFee: number;
  total: number;
}

export interface DayCharges {
  deliveryDate: string;
  charges: Charges;
}

export type VendorOrderStatus =
  | "sent"
  | "confirmed"
  | "confirmed_with_changes"
  | "dropped"
  | "in_transit"
  | "handed_over"
  | "checked_in"
  | "removed";

/** What the vendor changed on a line when confirming. Answered by the chef in flow 3. */
export type LineChange =
  | { kind: "short"; reason?: string }
  | { kind: "out"; backOn?: string; reason?: string }
  | { kind: "swap"; productId: string; name: string; pack: string; unit: string; qty: number; price: number; reason?: string }
  | { kind: "price"; newPrice: number; reason?: string };

export type AnswerChoice = "fine" | "find_elsewhere" | "accept" | "decline" | "dont_send";

/** The chef's answer to one change (flow 3). auto = applied by the no-answer rule. */
export interface LineAnswer {
  choice: AnswerChoice;
  by: string;
  at: string;
  auto?: boolean;
  /** For find_elsewhere: what was added and where. */
  elsewhere?: { vendorId: string; productId: string; name: string; qty: number; unit: string; vendorOrderId: string };
}

export interface DayAnswer {
  choice: "accept" | "remove";
  /** The original delivery day (shipment.deliveryDate moves when accepted). */
  from: string;
  by: string;
  at: string;
  auto?: boolean;
}

export interface OrderLine {
  id: string;
  productId: string;
  name: string;
  pack: string;
  unit: string;
  qtyOrdered: number;
  price: number; // vendor price at the time of ordering; locks at confirmation
  /** Set when the vendor confirms. Equals qtyOrdered when nothing changed; 0 when out or swapped. */
  qtyConfirmed: number | null;
  change: LineChange | null;
  answer: LineAnswer | null;
  /** Added by the chef via "Find elsewhere" for a short at another vendor. */
  addedFor?: string; // the original line id
}

/** One step of the box count chain (flow 4). */
export type Stage = "packed" | "dropped" | "departed" | "collected" | "handed_over" | "checked_in";

export interface BoxCheckpoint {
  stage: Stage;
  count: number;
  at: string;
  by: string;
  /** Who took the boxes: Speedy's clerk, barge receiver, property boat captain. */
  receiver?: string;
  /** Small JPEG data URL (compressed on the phone). */
  photo?: string;
  tempF?: number;
}

export type CheckInReason = "short" | "damaged" | "wrong_item" | "expired" | "too_warm" | "not_received" | "poor_quality";

export interface CheckInLine {
  lineId: string;
  result: "ok" | "problem";
  reason?: CheckInReason;
  /** Quantity affected (in the unit actually sent). */
  qty?: number;
  note?: string;
  photo?: string;
}

export interface CheckIn {
  at: string;
  by: string;
  /** Name typed as signature; "Accepted automatically" for the 48 h rule. */
  signedBy: string;
  boxes: number;
  tempF?: number;
  lines: CheckInLine[];
  auto?: boolean;
}

export interface CreditRequest {
  id: string;
  lineId: string;
  reason: CheckInReason;
  qty: number;
  amount: number;
  note?: string;
  photo?: string;
  /** rejected = the order desk decided a disputed credit in the vendor's favour. */
  status: "requested" | "approved" | "disputed" | "rejected";
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
  disputeReason?: string;
}

/** Card on file — a token from the card processor's hosted page. No card number ever reaches us. */
export interface CardOnFile {
  brand: string;
  last4: string;
  token: string;
}

/** One charge (or refund) on the buyer's card for MarketBVI's own charges (flow 5). */
export interface CardCharge {
  id: string;
  propertyId: string;
  /** transport = an extra car run to Gun Creek after a shipment moved to another day or sailing (founder 11/12: every run is charged). */
  kind: "order" | "adjustment" | "transport";
  /** For kind "order": the order and delivery day it covers. */
  orderId?: string;
  deliveryDate?: string;
  /** For kind "adjustment": ISO week start (Monday) and the order-days it covers. */
  weekOf?: string;
  covers?: { orderId: string; deliveryDate: string; serviceDelta: number }[];
  service: number;
  gunCreek: number;
  freight: number;
  cardFee: number;
  /** Negative = refund. */
  amount: number;
  /** owed = recorded, to be paid to MarketBVI by bank transfer (trial, paySettings.collectBy); paid = that transfer arrived. */
  status: "pending" | "charged" | "failed" | "refunded" | "owed" | "paid";
  attempts: number;
  lastAttemptAt: string;
  card?: string; // "Visa •••• 4242"
  processorRef?: string;
  failReason?: string;
  /** When it first failed (new orders pause after paySettings.pauseOrdersAfterFailedDays). */
  firstFailedAt?: string;
  /** Bank transfer received (status "paid"): when, the transfer reference, and who at the order desk recorded it. */
  paidAt?: string;
  paidRef?: string;
  paidBy?: string;
}

/** What the buyer pays one vendor in a month-end run (snapshot at approval). */
export interface PaymentLine {
  vendorId: string;
  invoices: { vendorOrderId: string; amount: number }[];
  credits: { creditId: string; amount: number }[];
  /** Credits still requested or disputed: held, not paid, until decided. */
  held: { creditId: string; amount: number }[];
  /** Held amounts from earlier runs released (credit rejected) — paid now. */
  released: { creditId: string; amount: number }[];
  total: number;
  receivedAt?: string;
  receivedBy?: string;
}

export interface PaymentRun {
  id: string; // PR-saba-rock-2026-12
  propertyId: string;
  month: string; // "2026-12"
  payDate: string;
  approvedAt: string;
  approvedBy: string;
  sentAt?: string;
  sentBy?: string;
  lines: PaymentLine[];
  total: number;
}

/** Order desk task raised automatically (flow 4). */
export interface Problem {
  id: string;
  kind: "count_off" | "no_boat";
  orderId: string;
  vendorOrderId: string | null;
  propertyId: string;
  stage: Stage | null;
  expected: number | null;
  got: number | null;
  text: string;
  createdAt: string;
  dueBy: string; // fix within 4 h
  status: "open" | "sorted";
  sortedBy?: string;
  sortedAt?: string;
  resolution?: string;
}

/** A confirmation waiting for its second sign-off (the same shape the confirm screen sends). */
export interface ConfirmDraft {
  input: {
    lines: Record<string, { qtyConfirmed: number; change: LineChange | null }>;
    boxesPacked: number | null; // null: counted at the drop (29/12)
    heavyBoxesPacked: number | null;
    newDayOffer: string | null;
    vendorNote: string;
  };
  by: string;
  at: string;
}

export interface VendorOrder {
  id: string; // MB-3001-RW
  /** The kitchen's PO number for this vendor's part of the order (their series or typed by the chef). Absent = the id. */
  poNumber?: string;
  orderId: string;
  vendorId: string;
  propertyId: string;
  status: VendorOrderStatus;
  shipment: PlannedShipment;
  lines: OrderLine[];
  note: string;
  confirmBy: string; // ISO timestamp (1 pm the weekday before delivery; 2:30 pm for a late addition)
  confirmedAt: string | null;
  confirmedBy: string | null;
  boxesPacked: number | null;
  heavyBoxesPacked: number | null;
  /** Vendor can't make the day and offers another (whole vendor order). */
  newDayOffer: string | null;
  newDayAnswer: DayAnswer | null;
  vendorNote: string;
  /** Photo of the packed boxes, taken when the vendor confirms (optional; JPEG data URL). */
  packPhoto?: string;
  /** Two-sign-off vendors: the first person's confirmation, waiting for a second person to approve. */
  confirmDraft?: ConfirmDraft | null;
  /** Times the order desk sent a reminder. */
  reminders: number;
  /** Flow 4: box count chain after "packed" (packed = boxesPacked). */
  checkpoints: BoxCheckpoint[];
  checkIn: CheckIn | null;
  credits: CreditRequest[];
}

export type OrderStatus = "ordered" | "confirmed" | "on_the_way" | "arrived" | "checked_in" | "closed";

export interface OrderEvent {
  at: string; // ISO timestamp
  who: string;
  onBehalfOf?: string;
  text: string;
}

export interface Order {
  id: string; // MB-3001
  propertyId: string;
  placedBy: string;
  placedAt: string;
  requestedDate: string;
  status: OrderStatus;
  vendorOrderIds: string[];
  /** Estimated MarketBVI charges per delivery day; final charge happens at vendor confirmation (flow 5). */
  estimatedCharges: DayCharges[];
  events: OrderEvent[];
}

export interface Session {
  kind: "buyer" | "vendor" | "team" | "driver";
  userName: string;
  propertyId?: string;
  vendorId?: string;
  /** Live app: the person's roles at this place (decides which tabs and buttons show). Demo: absent = every role. */
  roles?: Role[];
}
