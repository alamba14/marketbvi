# Progress

**Live pilot with real kitchens and vendors: 18 December 2026 (founder, 4/12).** All 5 flows are live on marketbvi.vercel.app (Supabase, Google sign-in, roles, two-step codes, alerts, offline check-in, QR invites, setup screen). Left before the 18th: founder setup (sign-ups on, Twilio, setup visits entered in Kitchens and vendors, invites), the live rehearsal, and the pilot's payment mode (see "Pilot on 18/12").

## Pilot on 18/12 — what's ready, what the founder does
- Ready: ordering, confirming, delivery chain, check-in (with no signal), credits, weekly adjustments, pay day with bank file (CSV), alerts (send once Twilio keys are in), QR invites, Kitchens and vendors setup, contact buttons.
- Founder: Supabase sign-ups ON; Twilio keys in Vercel; enter each pilot kitchen and vendor (Kitchens and vendors), boat phones, approvers; import trade price lists (Catalog import); QR-invite each person; run the rehearsal before ~10/12.
- Payments for the pilot (until a processor is chosen): MarketBVI's own charges are recorded in the app and invoiced by hand; vendors are paid by each kitchen's bank from the pay-day file (CSV, accounts masked: the kitchen's accounts person adds them in their bank). Bank-specific file formats once each bank sends a sample.

- [x] (4/12) **Role retest (round 3)** on the latest version: all round-2 items confirmed fixed; new findings fixed:
  - Blocker: the driver screen crashed on load (a zustand selector built a new array each render) — fixed and smoke-tested.
  - A paused or still-setting-up kitchen is no longer hidden everywhere: it stays listed (deliveries, credits, pay day carry on); only new orders are refused, with a plain message on Home and the cart (`Property.hold`, tested).
  - QR invites: money and team roles (order desk, account manager, accounts, purchasing, owner, vendor office) are 1 person and 2 days at most; known roles only (also in Postgres, **migration 0013**, applied live); scanning again with the role already held takes no use; an invite that can't be used is forgotten on the phone (no sign-in loop), Google errors show on sign-in; someone already signed in confirms "Join as …" first. Tested on Postgres.
  - Setup: area and delivery point must match (Valley → Spanish Town, North Sound → Gun Creek; the point follows the area); a kitchen needs its bank to go active; vendors need bank, last 4 and phone; no Sunday days. Pay day refuses a vendor with no bank details (never a blank bank-file line).
  - Smaller: server refuses drops before the day before delivery (screen keeps the 6 pm rule); weighed lines show the real weight also with a price change, and the line total; over-limit weight never shows a capped line; cart after 6 pm says "Pick a day" instead of an old arrival and minimum; Pay stays on the month just approved/sent and says "so far this month" before the preview day; after a check-in, the next delivery on the same order opens from there (also with no signal); driver's "leave at Spanish Town" card goes once Gun Creek boxes are collected; contact links say who is writing and the account menu has the same three; Call buttons hidden with no phone; moved drops show their own drop time; one wording for roles that can't answer.
  - Live data to complete (setup screen): Supa Valu, OneMart, Botella and Mangia have no bank details (their pay day can't be approved until added); Mangia and Test Vendor have no phone.
  - Not built: pausing a vendor (vendors have no status yet).
- [x] (4/12) **Two-step codes switched OFF for now** (founder: move freely while testing). One setting, `securitySettings.twoStepRequired` in src/domain/settings.ts, drives every check (server `hasTwoStep`, screens `TwoStepGate`). **Switch it back ON before real money moves** (pay day approvals, card changes).
- [x] (4/12) **Kitchens and vendors setup screen** (admins, two-step): add/edit hotels and restaurants (kind, area, Gun Creek or Spanish Town, own barge days, boat phone, approver + backup, bank, pay day, status Setting up / Ordering / Paused — active needs an approver) and vendors (short code unique, drop points, delivery days, minimum, phone, bank + last 4 only). Rules in `src/domain/setup.ts`, saved in `src/data/supabase/setup.ts`; tested. New orders use changes at once (catalog loads per request).
- [x] (4/12) **QR invites** (founder; migration 0012, package `qrcode` approved): admins create an invite for one place + role (never admin), valid 1–30 days, 1–20 people; the QR opens /join/<code> → Google sign-in → the role is given at once (one use taken atomically; cancelled/expired/used refused; tested on Postgres). Account menu → Invite with QR code; also Copy link / Send by WhatsApp.
- [x] (4/12) **Contact MarketBVI** (+1 284 341 8724, WhatsApp / call / email): account menu, sign-in errors, waiting-for-access, Home, vendor Today, driver.
- Founder: Supabase → Authentication → Sign In / Providers → "Allow new users to sign up" must be ON (it was off: "Signups not allowed for this instance").
- [x] (4/12) **Role retest (round 2)**: the 5 testers confirmed the round-1 fixes; their new findings are fixed too: drivers no longer download prices (catalogue zeroed by the server, tested), buyer notes hidden from drivers, Gun Creek count-offs shown, "No boat" remembered and handled with no signal, waiting hand-overs not tapped twice; moved drops not late in To do; boat phone for admins behind two-step; desk drops per vendor and drop point, logged for the vendor; live sessions without roles get no extra screens; credit card on the vendor's order page uses the 48 h rule and desk labels; packers can re-send the office's prices; weighed weights shown to vendor and kitchen, over-limit weight refused; swap wording; Home banner counts only unanswered changes and words it for roles that can't answer; Home check-in banner opens check-in directly (works offline); a refund to a declining card is retried, never recreated (tested); Home shows only failed charges; Pay row says Approved/Sent.
  - Still open: server-side drop window (screen only, by choice); order desk phone number and boat phones (founder data); "find elsewhere" stays other vendors only.
- [x] (4/12) **Role test fixes** (5 testers, report: https://claude.ai/artifact/9RTZQUQxueFWsuUH3MuR4E). All 14 serious problems and the smaller ones fixed in 4 batches:
  - Roles carried into the session per place (`src/domain/roles.ts`, one list for server + screens): each role sees only its tabs and buttons; packing staff can't set prices (server too); admin screens for admins only; drivers record only their own steps (server).
  - Cart never switches the day silently at 6 pm; check-in finishes cleanly; problem quantity starts at 1.
  - Money: real weight for by-weight items (±20%), remittance advice in full, pay month due first and approval only from preview day, order desk records cards (brand + last 4) until the processor, credits 48 h for vendor then desk.
  - Delivery day per sailing; driver sees the day ahead, Valley boxes to leave, call the boat, offline hand-over, morning run text; desk can record a forgotten drop; two-step reset; boat phones (migration 0011); "Poor quality" reason.
  - Wording and layout fixes for every role (search typos, typeable quantities, plurals, minimum in the service-charge label, late labels, To do counts, etc.).
  - Founder decisions applied (4/12): packers no prices; late confirm/answers allowed until the drop and logged "Late"; credits after 48 h desk only; ±20% weight; driver texts + boat call buttons; order desk call/WhatsApp (needs the number in `contactSettings.orderDeskPhone`).
  - Open: the order desk's phone number (founder); "find elsewhere" offers other vendors only (same-vendor alternatives are the vendor's swap).
- [x] (4/12) **Bartender role** (migration 0010): a buyer role like chef — orders from the whole catalog, answers changes, checks in, gets the kitchen's texts; can't approve pay or see the card. In People and access and the role list; tested in permissions.test.ts.
  - **Order approvals stay in v2** (founder, 4/12). Decided for when they come: switched on per hotel/restaurant at setup (small places leave it off); one chosen approver (e.g. Purchasing for its department); orders from others wait for that approver before vendors see them; not approved by the 6 pm cutoff → the order is held (not sent) and the order desk calls the approver; a reminder text before.
- [x] (3/12) **Live rehearsal set up** (migration 0009 + `supabase/rehearsal.sql`, applied live): MarketBVI Test Kitchen (Gun Creek, demo card 4242) and Test Vendor (Speedy's Road Town, Mon–Sat, 8 products), marked `is_test`; they trade only with each other and only the team and people with a test role see them. Founder has Test Kitchen (purchasing), Test Vendor and Driver roles; account menu → Switch role. Script: "MarketBVI live rehearsal" doc (https://claude.ai/artifact/QCMorTo8ApTSSSSRZppnjR). Dry run: order for Sat/Tue plans Speedy's 10:40 → Gun Creek 11:45; card charge at confirmation $156.39 for 6 boxes (2 heavy).
  - Founder's real roles (Ikigai chef/owner, Mangia vendor) are still on his account: remove them in People before real staff take those roles, if they were only for testing.
- [x] (3/12) **Text alerts** (founder added to v1, see SCOPE.md; migration 0008): rules in `src/domain/alerts.ts` (tested) — vendor new order (grouped), 7 pm confirm reminder, kitchen changes to answer + 9 pm reminder, boxes on the way (ETA per sailing), at Gun Creek (who took them), check-in reminder, vendor credit requests, order-desk problems, approver preview day and pay day. Each thing texted once ever (`alert_keys`), never 9:45 pm–6:30 am (waits for morning if still relevant), 25 a day per person cap. Sent by the 5-minute job through Twilio's API (no package); until the keys are in Vercel every alert is logged as "Not sent" so the team can check them. People and access: phone + Text / WhatsApp / Off per person. Account menu → Texts sent: the log + "Send me a test text".
  - Founder: create a Twilio account, buy a number that can text +1 284, put TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM in Vercel (docs/SUPABASE_SETUP.md). WhatsApp needs Meta-approved message templates: later.
- [x] (3/12) **Check-in with no signal** (scope: the one offline flow): the order screen keeps a copy of each delivery on its way on the phone and asks the service worker to keep its check-in screen; with no signal the check-in opens from that copy, photos stay on the phone, and it's saved to an outbox (`src/state/offlineCheckIn.ts`). The outbox sends when signal is back (on reconnect, on focus, every 30 s, or "Send now"), uploading photos first; the check-in keeps the time it was really done if believable (`checkInTime`, tested) and the order log says "done at … with no signal, sent at …". A refused one stays on the phone with the reason. Browser-tested offline.
- [x] (3/12) **Two-step codes** (Supabase MFA, authenticator app — free, no texts): needed once per sign-in to approve a pay run, mark it sent to the bank, change the card on file, and to open People and access / Catalog import. Checked on the server (`twoStep` in permissions.ts + the admin routes, tested); the screens walk people through setup (open in app / scan / type key → 6-digit code). Lost phone: the team removes the old code (docs/SUPABASE_SETUP.md).
- [x] (3/12) **Opens like a real app** (PWA): manifest + icons (`npm run icons` from scripts/app-icon.svg), full screen from the home screen, safe areas for iPhone, small service worker (pages always from the network, "No signal" screen offline, app files cached; data and sign-in never cached). Account menu → "Put on home screen" (Android: install prompt; iPhone: Share → Add to Home Screen how-to). Chrome reports it installable.
- [x] (3/12) **Photos in Supabase Storage** (migration 0007, private `photos` bucket): phones upload a 1280 px JPEG and the row keeps only its name; Storage only answers people with a role; the server refuses anything else as a photo. Demo mode still keeps small photos in the browser. Before this, every request loaded every photo.
- [x] (3/12) Privacy page (draft, for the lawyer) at /privacy, for publishing Google sign-in.
- [x] (1/12) Added Ikigai and The Mangrove (restaurants at Biras Creek, North Sound → Gun Creek, no barge) to the demo data and the live Supabase database. Approvers and bank: to confirm at the setup visit.

## Catalog import (started 2/12)
- [x] Importer for the vendor product list (`MarketBVI_products_import.csv`, 1,749 products from the 29/10 vendors chat): `npm run catalog:import -- file.csv` → `supabase/catalog_import.sql` + `docs/catalog-import-report.md`. Rules in `src/domain/catalogImport.ts` (tested): unit price wins, per-lb items sold by weight, bottles for wine/spirits, case when only a case price exists; mixed categories decided by product name; unknown vendors and unpriced rows reported, never guessed; adds vendors Supa Valu, OneMart, Botella, Mangia, Mr Fish with placeholder drop points/days/minimums (to confirm); upserts by vendor + SKU, deletes nothing.
- [x] (2/12) Founder sent the latest catalogue (2/12 version): `data/catalog/MarketBVI_Catalogue_products_import.csv` (1,749 rows, 10 vendors) + `MarketBVI_Vendor_Catalogue.xlsx`. Import result: 1,738 products, 11 skipped (no price: Supa Valu dairy), 118 flagged notes kept — see `docs/catalog-import-report.md`. Exact mapping of the sheet's 74 categories; beer/water/soft drinks by the case; RiteWay "unit = case/pack" rows as cases.
- [x] **Catalog import screen** for admins (`/team/catalog`, account menu → Catalog import; `/api/catalog/import`): upload CSV → preview → Import. Removes the 31 demo products (never one an order uses). Shop shows 30 per group with "Show all".
- [x] (2/12) Founder ran the first live import: 1,738 products from 10 vendors live; demo products gone.
- Prices are mostly public retail (Mangia's are trade, prepared for Biras Creek). Vendors correct prices when confirming (flow 2); real trade price lists per vendor are the next data step.

## Design B pass (branch `design-b`, 1/12)
- [x] Design B look across the app: pale sea + white cards (no borders), mist for quiet text, Bricolage headings, palm main button, mango = moving / due soon, coral = late
- [x] Top bar with the logo and an account chip (sign out / switch account) on every signed-in screen; line icons in the tabs with a mango dot for the open tab
- [x] Drawn product pictures (by product name) and the drawn island map with live routes (Speedy's ferry, Gun Creek road, Trellis Bay barge) on Home, Your order, order detail and the sign-in page
- [x] Buyer: Home (greeting, change/check-in banners, map, next delivery card, order-by row), Shop (search, sort by type/vendor, chips, ink cart bar), Your order (day chips, plan card with map, collapsible vendors, money split), Orders (on the way / delivered), order detail (headline, map, timeline, vendor cards, charges, messages)
- [x] Vendor packing rows re-laid out for a 390 px phone; team task cards with priority side bars and the due pill above the title
- [x] Ported from the design B artifact: order desk **Orders by stage** (7-stage strip, stage sections with who/when/what to check, order cards with stage track, placed/delivery/route, next step, facts, inline tasks, vendors) and **To do** (priority filters, Do next, blocks in the order the day runs, time limit box, "Not working? Steps to fix it", the playbook, Done today); team tabs Orders · To do · Delivery day · Pay day (Problems opens from tasks); vendor **Today** ("N things to do": pack and confirm, waiting for the kitchen, drop off inline), **On the way** (map + list), **Payments** (next pay day total, credit requests, coming on pay day, paid); buyer **Pay** ("Still to settle", pay day card with track, history, card charges). Real rules kept where the prototype differs (month-end statement, not weekly).
- [x] (2/12) Order desk can move a shipment before it leaves (`moveShipment`, src/domain/reroute.ts): the day after (Mon–Sat, or the next barge day), the 1:30 from Road Town, the 1:00 from Trellis Bay (runner), barge → Speedy's from Trellis Bay (up to 8 boxes). Wired into the To do fix steps; every move is logged to the order and the chef sees the new day and time.
  - Money: a move never charges twice. If the old day was charged, the charge moves with the shipment (nothing else left that day) or the new day is marked as covered ($0); the weekly adjustment settles the service charge.
  - **Founder (2/12):** extra delivery is charged only for a buyer cancellation/change with < 12 h notice, or when it's the buyer's fault and applicable (`deliverySettings.extraDeliveryNoticeHours`). Today's order desk moves are all vendor/transport causes → not charged. Backup sailing times confirmed for now.
  - Later: buyer-initiated change/cancel of a delivery (needs the 12 h rule).
- [ ] Not ported: AI order assistant / voice drafts (E13) and the Drafts tab; Mobbin/Refero reference pass (connectors not connected)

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

- [x] **Flow 4 — Deliver and check in**, on dummy data (`src/domain/delivery.ts`, migration 0004):
  - Box count chain per route — Gun Creek: Packed › Dropped › Ferry › Spanish Town › Gun Creek › Kitchen; Valley collect and barge: Packed › Dropped › Ferry/Barge › Kitchen. Green when it matches packed, coral "n of N" when not; steps can't be skipped
  - Vendor: Drop off (place, deadline, label) → Mark as dropped → count again from 0, clerk / barge receiver name, photo (compressed on the phone). Only after every change is answered. "On the way" tab with the chain for each order
  - Order desk "Delivery day": morning drops (late after 10:00, Call), Speedy's 10:40 sailing and each barge with counters pre-filled → "Ferry left — save counts and send ETAs", ETA text per property with Copy for WhatsApp, driver progress, kitchens to check in (Remind after 2 h)
  - Driver screen: Spanish Town pickup (Collected) and Gun Creek hand-over per property (counts, handed-to name, photo, No boat yet). No prices
  - Problems tab: a count that changes from the previous step (or no boat) becomes a Problem due in 4 h, with steps to fix it, Sorted out (with what happened), Ask for recount, Call. A box missing earlier is raised once, not at every later step
  - Kitchen check-in: count boxes from 0, cooler °F for cold lines, each line OK / Problem (short, damaged, wrong item, expired, too warm, invoiced not received) with qty, note, photo (required except short), All good, sign. Problems become credit requests (qty × price sent)
  - Vendor answers credits: Approve / Dispute with reason; buyer sees the status. 48 h after arrival the delivery is accepted automatically (scheduled job stand-in)

- [x] **Flow 5 — Settle**, on dummy data (`src/domain/settle.ts`, migration 0005):
  - Card charge per order-day for MarketBVI only (service + Gun Creek + Speedy's freight + 3.5% card fee) as soon as every vendor has confirmed, or at 9:30 pm for those that did; receipt on the order and in Pay. Mock card processor (token only, no card numbers)
  - Failed charge: order still goes out, retried every 24 h, Retry now (buyer and order desk), new orders pause after 3 days
  - Weekly adjustment: one refund / top-up per buyer per week after the week ends (or "Run adjustments now"): service charge recalculated on delivered value after approved credits; logistics never adjusted. Brief's $60 → $9.32 example passes (rounding fixed for refunds)
  - Month statement per vendor: checked-in invoices − approved credits; requested / disputed credits held (never block the rest); held credits rejected later are released onto the next month
  - Buyer Pay: statement by vendor, pay date (5th of next month per property), preview, approver + backup, Approve once → bank file (generic CSV, masked accounts) → "I've sent it to the bank"; MarketBVI card charges and refunds; demo working / declining card
  - Vendor Payments: "No commission", open statement per buyer, remittance advice when sent, Received
  - Order desk Pay day: approvals per property and month (Remind approver, late +N days), failed card charges (Retry), credits to decide (disputed or unanswered 48 h: Approve credit / No credit), weekly adjustments

## Supabase — in progress (29/11)
- [x] Business logic split from storage: `src/data/core/service.ts` (all rules) + `Store` interface; the demo runs on `localStore` with identical behaviour (all tests unchanged)
- [x] Postgres store `src/data/supabase/pgStore.ts` + row mappings `rows.ts`: loads the working set, writes only changed rows in one transaction, appends new order events; round trip tested on a full month of data (changes, answers, new day, delivery, check-in, credits, charges, pay run)
- [x] Migrations reviewed and fixed before first apply: `memberships` (Postgres rejects nullable primary-key columns → id + unique index + role/scope check), `orders.placed_by` (name) + `placed_by_user`, `vendor_orders.arrives_at` / `goods`, `recorded_by` instead of `by`
- [x] `supabase/seed.sql` generated from the demo seed (`npm run db:seed-sql`)
- [x] Dependencies approved (founder, 29/11): `@electric-sql/pglite` (dev), `postgres` (server driver)
- [x] Migrations + seed apply on a real Postgres in every test run; every table has RLS on; memberships role/scope rules enforced (found and fixed: `pgcrypto` not needed)
- [x] A full month of all five flows on Postgres gives exactly the same data as the demo store (`pgStore.test.ts`)
- [x] Server API: `POST /api/repo/<method>` → signed-in user + memberships → permission table (`src/server/permissions.ts`, tested) → service on Postgres; server sets who acted; drivers never see prices; demo-only actions refused
- [x] Browser `httpRepo` + `getRepo()` switch on `NEXT_PUBLIC_DATA_SOURCE` (`mock` default = the demo, `supabase` = real)
- [x] Real sign-in: Supabase Auth email + password, show/hide, same message on "forgot password" whether or not the email exists, `/reset` page, pick a role when you have several, sign out
- [x] Scheduled jobs endpoint `/api/cron/due` (protected by CRON_SECRET), run every 5 min by Supabase pg_cron (Vercel free plan only allows daily crons)
- [x] **docs/SUPABASE_SETUP.md** — step-by-step for the founder: project, tables, auth settings, users + roles, Vercel env vars, check, scheduled jobs
- [x] Supabase + Vercel set up and live at https://marketbvi.vercel.app (1/12, see docs/SUPABASE_SETUP.md → Status)
- [x] (2/12) **Fixed:** every database query with a text value hung on the live site (transaction pooler vs postgres.js); now the session pooler. The 5-minute job answers again.
- [x] (2/12) Google sign-in (Continue with Google, email as fallback), `/auth/callback`, "access comes next" screen, **People and access** for admins (migration 0006: `people` + RLS fixes on memberships). Founder set up Google Cloud + Supabase providers.
- [ ] ~~Parked (founder 1/12):~~ testing email + password sign-in. Founder wants **Google sign-in** instead (Supabase Google provider) — do it later, together with turning off public sign-ups and setting the Site URL / redirect URLs. Until then an account with no membership can sign in but sees nothing (the server refuses every call).
- [ ] Next: 2-step codes for required roles (Supabase MFA), photos to Supabase Storage, sign-in by mobile number, admin screens for users/roles (instead of SQL), Speedy's site check (approved)
- Known limits to fix before scale: pgStore loads everything (fine for the pilot, then load open orders + current month); two people editing the same vendor order at the same second → last write wins (add a version check)

## Before go-live (the real stuff)
1. **Supabase**: connect `src/data/supabase` behind `getRepo()`; apply migrations 0001–0005; seed real catalog (1,749 products) via the import screen (E2-2)
2. **Login and roles**: Supabase Auth (email/mobile + password, 2-step codes for accounts, purchasing, vendor admin, order desk, driver, admin); memberships; replace the demo sign-in
3. **Permissions**: finish RLS policies for every table; API role checks on every write (approving a pay run needs accounts/purchasing + fresh 2-step code)
4. **Scheduled jobs** server-side (replace `DueJobs`): 9:30 rule, card charges at 9:30 pm, retries, 48 h auto-accept, weekly adjustments, reminders
5. **Payments**: card processor decided later (founder, 29/11): a payment link per charge, or a processor on a US bank account. Either plugs into `core/cardProcessor.ts`. Then hosted card page / link + tokens, charge / refund API; bank file formats from CIBC FirstCaribbean, FirstBank, Republic Bank; encrypted vendor bank details
6. **Offline + PWA** for drop / driver / check-in; photo upload to Supabase Storage (~300 KB)
7. **Notifications**: push, email, SMS (ETAs to boat captains, failed charges, statement previews)
8. **Security**: audit log viewer, error monitoring, backups, staging + production on Vercel, BVI Data Protection Act privacy policy
9. Not yet built from the brief: admin screens (E11), catalog import (E2-2), re-routing buttons, invoice PDF, vendor's own invoice number, catch-weight actual weights, late-payment ladder actions beyond the flag

## Not built yet (from the brief, flow 4 area)
- Offline queue for drop / driver / check-in screens (rule 11) — comes with the PWA step before go-live
- SMS ETAs to boat captains (Copy for WhatsApp for now); real push notifications
- Re-routing buttons (1:30 sailing, Trellis Bay 1:00, move to tomorrow) and "Report a last-minute change"
- Who pays a credit by where the count broke (vendor / Speedy's claim / MarketBVI) — all credits go to the vendor for now

## Open questions for the founder
- Gun Creek $35 hand-over and the $10 minimum are charged per order: two orders for the same day pay twice. Keep per order, or combine a kitchen's orders for the same day?
- Contact email is a personal Gmail (alamba14@gmail.com): use a MarketBVI address before the pilot?

## Speedy's timetable (29/11)
- Published passenger timetable now in `src/domain/settings.ts` (`speedysTimetable`, source: BVI Tourist Board ferry schedules, read 29/11/2026, "subject to change"). Road Town → Spanish Town Mon–Thu 7:45, 9:00, **10:40**, 1:30 pm, 4:30 pm; Friday extra 6:00 pm; **no Sunday**. Trellis Bay → Spanish Town daily 6:30, 9:00, 1:00 pm, 4:30, 6:30, 9:00 pm (+ weekend 11:30 am, Fri–Sun 11:15 pm).
- Our planned sailings all exist: 10:40 normal, 9:00 early, 1:30 pm and Trellis Bay 1:00 pm backups.
- Still to confirm with Speedy's: Friday and Saturday regular Road Town trips (the board lists Mon–Thu only), cargo cut-off per sailing, freight rates, holiday schedule. Speedy's own site (speedysbvi.com) not read yet.

## Decisions (founder, 28/11/2026)
- **Monday orders close on Saturday:** cutoff 6 pm, vendor confirmations 8 pm (call 8:15), chef answers 9:30 pm — all Saturday evening. No Sunday evening work. (`eveningBefore()` in dates.ts; the cart and placeOrder both enforce the cutoff.)
- **Find elsewhere meets the other vendor's minimum:** the top-up plus whatever the kitchen already has with that vendor on the same order and day must reach its minimum; otherwise Add is disabled with "add $X more" (enforced in the repo too).
- No Sunday deliveries in v1 (planner offers Mon–Sat).
- Vendor minimums warn **and** block sending until met or the lines are removed (enforced in the cart and in placeOrder).
- Heavy-box estimate before packing: 1 heavy box per heavy product line — approved.
