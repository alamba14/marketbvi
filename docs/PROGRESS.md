# Progress

**Current flow: 3 — Answer changes (chef answers by 9:30 pm, or the 9:30 rule)**

## Done
- [x] Scope locked (`docs/SCOPE.md`), rules (`CLAUDE.md`), stack: Next.js 15 + Tailwind 4 + Supabase + Vercel
- [x] Domain: money (worked example $2,000 → $505.08 tested), planner (Speedy's vs barge, vendor days, barge-only vendors, Valley collect), Tortola dates
- [x] Supabase schema for flow 1 (`supabase/migrations/0001_init.sql`) — not yet connected
- [x] **Flow 1 — Order**, on dummy data: demo sign-in → Shop (search, by vendor/category, availability) → Your order (day chips, cutoff countdown, arrival line, planner notes, vendor minimums, notes, route plan, charges split goods vs card) → Send → order detail with per-vendor status and messages → vendor Today queue and order contents

- [x] **Flow 2 — Confirm**, on dummy data (`src/domain/confirm.ts`, migration 0002):
  - Vendor "What to pack": tick each line, − / + to short, Change → Out of stock (back-on date) / Offer a swap (product, qty, price) / Price changed? + optional reason; "Can't make [day]? Offer another day" (only days the vendor delivers, never Sunday); note to the kitchen; boxes packed + heavy boxes; box labels; one button "Confirm order (with N changes)"; can change the confirmation afterwards
  - Buyer: red "N changes to review — answer by 9:30 pm" banner on the order and on Home; each change in red under its line; goods as confirmed; boxes packed; vendor note; MarketBVI charges recalculated from packed boxes; every confirmation in the order messages
  - Order desk (`/team`): vendors not confirmed, sorted late first — waiting / due now (8:00) / "Late — call now" (8:15); Confirmed by phone (same confirm screen, logged "MarketBVI · … for <vendor>"), Call, Remind (counted, logged); confirmed list with change counts
  - Rules enforced in the repo too: only the vendor's own orders, valid boxes, heavy ≤ boxes, new price ≠ old, swap ≠ same product

## Next (flow 3)
- Buyer answers each change: Short → Find elsewhere / That's fine; Swap → Accept / Decline; Price → Accept / Don't send it; New day → Accept / Remove vendor
- 9:30 rule applied automatically (and by the order desk): send what's available, decline swaps and price rises, accept a new day
- Answers reach the vendor at once; charges recalculated; order desk "Chef hasn't answered" task

## Open questions for the founder
- **Monday deliveries:** the 6 pm cutoff and the 8 pm vendor confirmation for a Monday fall on **Sunday evening**. Do vendors and the order desk work Sunday evenings, or should Monday orders close Saturday (cutoff 6 pm, confirm 8 pm Saturday)?

## Decisions (founder, 28/11/2026)
- No Sunday deliveries in v1 (planner offers Mon–Sat).
- Vendor minimums warn **and** block sending until met or the lines are removed (enforced in the cart and in placeOrder).
- Heavy-box estimate before packing: 1 heavy box per heavy product line — approved.
