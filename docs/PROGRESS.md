# Progress

**Current flow: 2 — Confirm (vendor packs and confirms by 8 pm)**

## Done
- [x] Scope locked (`docs/SCOPE.md`), rules (`CLAUDE.md`), stack: Next.js 15 + Tailwind 4 + Supabase + Vercel
- [x] Domain: money (worked example $2,000 → $505.08 tested), planner (Speedy's vs barge, vendor days, barge-only vendors, Valley collect), Tortola dates
- [x] Supabase schema for flow 1 (`supabase/migrations/0001_init.sql`) — not yet connected
- [x] **Flow 1 — Order**, on dummy data: demo sign-in → Shop (search, by vendor/category, availability) → Your order (day chips, cutoff countdown, arrival line, planner notes, vendor minimums, notes, route plan, charges split goods vs card) → Send → order detail with per-vendor status and messages → vendor Today queue and order contents

## Next (flow 2)
- Vendor "Pack and confirm": tick lines, short (− / +), Change → out of stock / swap / price changed, offer another day, note, boxes packed (incl. heavy), Confirm
- Buyer sees each change at once on the order; order status → Confirmed when all vendors confirm
- Order desk list of vendors not confirmed at 8:15 pm (first team screen)

## Decisions (founder, 28/11/2026)
- No Sunday deliveries in v1 (planner offers Mon–Sat).
- Vendor minimums warn **and** block sending until met or the lines are removed (enforced in the cart and in placeOrder).
- Heavy-box estimate before packing: 1 heavy box per heavy product line — approved.
