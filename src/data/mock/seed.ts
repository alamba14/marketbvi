// Dummy data for building the flows. Prices are DEMO values (roughly public
// retail), not trade prices. Properties are real pilot targets but not signed.
import type { Product, Property, Vendor } from "@/domain/types";

export const properties: Property[] = [
  { id: "saba-rock", name: "Saba Rock", kind: "hotel", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [2, 4, 6], payDayOfMonth: 5, approver: "Kim, accounts", backupApprover: "Purchasing, Dee", bank: "CIBC FirstCaribbean" },
  { id: "oil-nut-bay", name: "Oil Nut Bay", kind: "hotel", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [1, 3, 5], payDayOfMonth: 5, approver: "Accounts, Rafael", backupApprover: "GM, Clare", bank: "FirstBank" },
  { id: "leverick-bay", name: "Leverick Bay", kind: "hotel", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [], payDayOfMonth: 5, approver: "Accounts, Sonia", backupApprover: "Chef Dwayne", bank: "Republic Bank" },
  { id: "little-dix", name: "Rosewood Little Dix Bay", kind: "hotel", area: "valley", deliveryPoint: "spanish_town_collect", bargeDays: [3, 6], payDayOfMonth: 5, approver: "Purchasing, Kim", backupApprover: "Finance, Paul", bank: "CIBC FirstCaribbean" },
  { id: "cocomaya", name: "CocoMaya", kind: "restaurant", area: "valley", deliveryPoint: "spanish_town_collect", bargeDays: [], payDayOfMonth: 5, approver: "Owner, Maya", backupApprover: "Chef Luis", bank: "FirstBank" },
  // Biras Creek, North Sound (both run by Biras). Approvers and bank to confirm at the setup visit.
  { id: "ikigai", name: "Ikigai", kind: "restaurant", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [], payDayOfMonth: 5, approver: "Manager (to confirm)", backupApprover: "Head chef (to confirm)", bank: "To confirm" },
  { id: "the-mangrove", name: "The Mangrove", kind: "restaurant", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [], payDayOfMonth: 5, approver: "Manager (to confirm)", backupApprover: "Head chef (to confirm)", bank: "To confirm" },
];

export const vendors: Vendor[] = [
  { id: "riteway", name: "RiteWay", short: "RW", dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 340 9000", bankName: "Republic Bank", accountMasked: "•••• 1123" },
  { id: "gourmet-foods", name: "Gourmet Foods", short: "GF", dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 100, phone: "+1 284 494 9567", bankName: "CIBC FirstCaribbean", accountMasked: "•••• 8841" },
  { id: "caribbean-cellars", name: "Caribbean Cellars", short: "CC", dropPoints: ["trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 150, phone: "+1 284 393 4470", bankName: "FirstBank", accountMasked: "•••• 3307" },
  { id: "tico", name: "TICO", short: "TI", dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [1, 2, 3, 4, 5], minimumOrder: 150, phone: "+1 284 494 2211", bankName: "CIBC FirstCaribbean", accountMasked: "•••• 5520" },
  { id: "french-deli", name: "The French Deli", short: "FD", dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 346 2195", bankName: "FirstBank", accountMasked: "•••• 7719" },
  { id: "steakation", name: "Steakation", short: "ST", dropPoints: ["speedys_road_town", "trellis_bay_barge"], deliveryDays: [2, 4, 6], minimumOrder: 100, phone: "+1 284 394 1130", bankName: "Republic Bank", accountMasked: "•••• 2290" },
  // Vendors that deliver on Virgin Gorda themselves (founder 13/12: in the demo so the desk can rehearse the route).
  // No late additions for now.
  { id: "supa-valu", name: "Supa Valu", short: "SV", dropPoints: ["vendor_virgin_gorda"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "+1 284 494 3600", bankName: "FirstBank", accountMasked: "•••• 4416", closedOnHolidays: true },
  { id: "rtw", name: "RTW (Rite Way Virgin Gorda)", short: "RV", dropPoints: ["vendor_virgin_gorda"], deliveryDays: [3, 5], minimumOrder: 0, phone: "+1 284 495 5555", bankName: "Republic Bank", accountMasked: "•••• 6602", ownDeliveryEta: "13:30" },
];

const p = (
  id: string, vendorId: string, name: string, category: Product["category"], pack: string, unit: string, price: number,
  extra: Partial<Product> = {},
): Product => ({ id, vendorId, name, sku: id.toUpperCase(), category, pack, unit, price, catchWeight: false, heavy: false, availability: "in", ...extra });

export const products: Product[] = [
  // RiteWay
  p("rw-limes", "riteway", "Limes", "produce", "Case 40 lb", "case", 58, { heavy: true }),
  p("rw-provisions", "riteway", "Ground provisions mix", "produce", "Box 20 lb", "box", 36),
  p("rw-tomatoes", "riteway", "Roma tomatoes", "produce", "Case 25 lb", "case", 46),
  p("rw-onions", "riteway", "Yellow onions", "produce", "Bag 50 lb", "bag", 42, { heavy: true }),
  p("rw-romaine", "riteway", "Romaine hearts", "produce", "Case 12 × 3", "case", 54, { availability: "low" }),
  p("rw-mahi", "riteway", "Mahi mahi fillet, fresh", "seafood", "per lb", "lb", 12.49, { catchWeight: true }),
  p("rw-eggs", "riteway", "Large eggs", "dairy", "Case 15 dozen", "case", 64),
  p("rw-chicken", "riteway", "Chicken breast, boneless", "meat", "Case 40 lb", "case", 129, { heavy: true }),
  // Gourmet Foods
  p("gf-mahi-frozen", "gourmet-foods", "Mahi mahi portions, frozen", "frozen", "Case 10 lb", "case", 89),
  p("gf-shrimp", "gourmet-foods", "Shrimp 16/20, frozen", "frozen", "Case 10 lb", "case", 145),
  p("gf-lamb", "gourmet-foods", "Silver Fern lamb rack", "meat", "per lb", "lb", 18.5, { catchWeight: true }),
  p("gf-butter", "gourmet-foods", "Unsalted butter", "dairy", "Case 36 × 1 lb", "case", 168),
  p("gf-cream", "gourmet-foods", "Heavy cream", "dairy", "Case 12 × 1 qt", "case", 72),
  p("gf-mozz", "gourmet-foods", "Fresh mozzarella", "dairy", "Tub 3 lb", "tub", 24, { availability: "out" }),
  // Caribbean Cellars
  p("cc-whispering", "caribbean-cellars", "Whispering Angel rosé", "wine_spirits", "Case 12 × 750 ml", "case", 312),
  p("cc-pussers", "caribbean-cellars", "Pusser's rum", "wine_spirits", "Case 12 × 1 L", "case", 228),
  p("cc-goose", "caribbean-cellars", "Grey Goose vodka", "wine_spirits", "Case 12 × 1 L", "case", 456),
  p("cc-prosecco", "caribbean-cellars", "Prosecco DOC", "wine_spirits", "Case 12 × 750 ml", "case", 168),
  // TICO
  p("ti-carib", "tico", "Carib beer", "beverage", "Case 24 × 12 oz", "case", 38, { heavy: true }),
  p("ti-redstripe", "tico", "Red Stripe", "beverage", "Case 24 × 12 oz", "case", 40, { heavy: true }),
  p("ti-fiji", "tico", "Fiji water", "beverage", "Case 24 × 500 ml", "case", 42, { heavy: true }),
  p("ti-coke", "tico", "Coca-Cola cans", "beverage", "Case 24 × 12 oz", "case", 28),
  p("ti-tonic", "tico", "Fever-Tree tonic", "beverage", "Case 24 × 200 ml", "case", 44),
  // French Deli
  p("fd-croissant", "french-deli", "Butter croissants", "bakery", "Dozen", "dozen", 30),
  p("fd-baguette", "french-deli", "Baguettes", "bakery", "Each", "each", 4.5),
  p("fd-brie", "french-deli", "Brie de Meaux", "dairy", "per lb", "lb", 22, { catchWeight: true }),
  p("fd-prosciutto", "french-deli", "Prosciutto di Parma", "meat", "per lb", "lb", 34, { catchWeight: true }),
  // Steakation
  p("st-ribeye", "steakation", "Ribeye, Angus", "meat", "per lb", "lb", 24.95, { catchWeight: true }),
  p("st-filet", "steakation", "Beef filet, centre cut", "meat", "per lb", "lb", 38, { catchWeight: true }),
  p("st-burgers", "steakation", "Burger patties 6 oz", "meat", "Case 40", "case", 96),
  p("st-pork", "steakation", "Pork belly", "meat", "per lb", "lb", 9.5, { catchWeight: true, availability: "low" }),
  // Supa Valu (delivers on Virgin Gorda itself)
  p("sv-rice", "supa-valu", "Parboiled rice", "dry", "Bag 50 lb", "bag", 38, { heavy: true }),
  p("sv-oil", "supa-valu", "Vegetable oil", "dry", "Jug 35 lb", "jug", 52, { heavy: true }),
  p("sv-water", "supa-valu", "Bottled water 16.9 oz", "beverage", "Case of 24", "case", 9.5),
  p("sv-foil", "supa-valu", "Aluminium foil 18 in", "supplies", "Roll 500 ft", "roll", 34),
  // RTW (Rite Way Virgin Gorda, delivers itself on Wednesdays and Fridays)
  p("rv-milk", "rtw", "Whole milk", "dairy", "Gallon", "gallon", 9.25),
  p("rv-bananas", "rtw", "Bananas", "produce", "per lb", "lb", 1.29, { catchWeight: true }),
  p("rv-coke", "rtw", "Coca-Cola 12 oz cans", "beverage", "Case of 24", "case", 24),
];


export const demoUsers = {
  buyer: { "saba-rock": "Chef Marco", "oil-nut-bay": "Chef Ana", "leverick-bay": "Chef Dwayne", "little-dix": "Purchasing, Kim", cocomaya: "Chef Luis", ikigai: "Chef, Ikigai", "the-mangrove": "Chef, The Mangrove" } as Record<string, string>,
  vendor: { riteway: "RiteWay office", "gourmet-foods": "Gourmet Foods office", "caribbean-cellars": "Caribbean Cellars office", tico: "TICO orders", "french-deli": "French Deli", steakation: "Steakation" } as Record<string, string>,
};
