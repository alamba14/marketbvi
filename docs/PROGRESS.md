# Progress

**Current flow: 4 — Deliver and check in (box count chain)**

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

- [x] **Flow 3 — Answer changes**, on dummy data (`src/domain/answers.ts`, migration 0003):
  - Chef answers each change on the order: Short/Out → Find elsewhere / That's fine; Swap → Accept swap / Decline; Price → Accept price / Don't send it; New day → Accept new day / Remove vendor
  - Find elsewhere: same or similar products from other vendors that can arrive the same day on the same boat; chef sets the quantity (units can differ); the line is added to that vendor's order (or a new vendor order), which then needs that vendor to confirm
  - 9:30 rule: shorts "that's fine", swaps declined, price rises not sent (price drops accepted), new day accepted — applied automatically after 9:30 pm the evening before (`runDueJobs`, today run every 30 s by `DueJobs`; later a Supabase scheduled function) and by the order desk button
  - Vendor sees each answer and a final "What to send" list; removed orders say "don't pack"; a vendor changing its confirmation clears the chef's answer on that line
  - Goods and MarketBVI charges recalculated after answers; an accepted new day is a separate delivery day (its own Gun Creek fee and service-charge minimum)
  - Order desk "Tonight": vendor confirmations, then "Chefs answer changes" (waiting / call the chef from 9 pm / past 9:30) with Answer with the chef (logged "MarketBVI · … for <property>"), Remind the chef, Apply the 9:30 rule

## Next (flow 4)
- Vendor drop off: Mark as dropped → count boxes again (counter starts at 0), clerk/receiver name, photo; mismatch → Problem
- Order desk: Ferry left / Barge left with counts → ETAs; driver: Collected at Spanish Town, Hand over at Gun Creek (name, photo, No boat yet)
- Box count chain shown green / coral "n of N" at every step; mismatches become Problem tasks
- Kitchen check-in: count boxes, each line OK or Problem (short, damaged, wrong, expired, too warm) with photo; All good; credits requested

## Open questions for the founder
- (none right now)

## Decisions (founder, 28/11/2026)
- **Monday orders close on Saturday:** cutoff 6 pm, vendor confirmations 8 pm (call 8:15), chef answers 9:30 pm — all Saturday evening. No Sunday evening work. (`eveningBefore()` in dates.ts; the cart and placeOrder both enforce the cutoff.)
- **Find elsewhere meets the other vendor's minimum:** the top-up plus whatever the kitchen already has with that vendor on the same order and day must reach its minimum; otherwise Add is disabled with "add $X more" (enforced in the repo too).
- No Sunday deliveries in v1 (planner offers Mon–Sat).
- Vendor minimums warn **and** block sending until met or the lines are removed (enforced in the cart and in placeOrder).
- Heavy-box estimate before packing: 1 heavy box per heavy product line — approved.
