# MarketBVI v1 — scope (locked 28/11/2026)

> One page. If it isn't on this page, it waits for v2. Changing this page is a founder decision, not a coding decision.

## Who it's for
Hotels, restaurants, beach bars and caterers in **North Sound and the Valley, Virgin Gorda**, who buy from Tortola wholesalers, markets, distributors and fishermen — and those **vendors**. Plus the **MarketBVI order desk** that keeps it all moving.
Pilot: real kitchens and vendors from **18 December 2026** (founder, 4/12; was 1 March 2027), 10 kitchens by end of March; 6 vendors (RiteWay, Gourmet Foods, Caribbean Cellars, TICO, French Deli, Steakation).

## The one job
**A chef orders from every Tortola vendor in one cart, picks only the day, and the boxes arrive at Gun Creek or Spanish Town with no surprises — every change known the day before, every box counted, one clear record of who owes whom.**

## The 5 core flows (v1)
| # | Flow | Who | Done when |
|---|---|---|---|
| 1 | **Order** — shop all vendors, one cart, pick the delivery day, app plans the route (Speedy's or barge), see charges, Send | Chef / purchasing | One order becomes one vendor order per vendor, each with a route, drop deadline and ETA, and lands in each vendor's queue |
| 2 | **Confirm** — vendor sees every line by 10:30 am the weekday before and confirms by 1 pm; confirms, shorts, swaps, changes a price or offers another day; enters boxes packed | Vendor | The buyer sees every change at once; unconfirmed vendors show up for the order desk at 1:15 pm |
| 3 | **Answer changes** — chef answers by 3 pm, or the no-answer rule applies | Chef | Every change has an answer the day before |
| 4 | **Deliver and check in** — box count at drop, ferry/barge, Spanish Town, Gun Creek and check-in; mismatches become order-desk tasks; line-by-line check-in with photo credits | Vendor, order desk, driver, receiver | One box count, checked at every hand-over; any mismatch is a task |
| 5 | **Settle** — card charged for MarketBVI's fees at confirmation; month statement per vendor; approver approves one bank file | Accounts | Statement matches the vendor's view to the cent |

Money rules for v1 (all settings, not code): service charge 15% on every order (founder, 13/12/2026: no 12% for large orders for now), $10 minimum, Gun Creek $35 up to 3 boxes + $8/extra box, Speedy's $6/box, $15/heavy box. No separate card fee (founder, 8/12/2026: covered by the service charge; was 3.5%). Vendors pay 0%. Goods money goes buyer → vendor by bank; MarketBVI never holds it.

**Added by the founder (3/12/2026):** text alerts (SMS, WhatsApp later) for the deadlines in flows 1–5 — new order, 7 pm confirm reminder, changes to answer and the 9 pm reminder, boxes on the way / at Gun Creek, check-in reminder, credit requests, problems for the order desk, pay day. Alerts only; ordering by WhatsApp still waits for v2.

**Added by the founder (8/12/2026):** **My list** in Shop — each kitchen's usual products from its own past orders, with a one-tap usual amount. Saved lists, Order again, favourites and standing orders still wait for v2. **Vendors keep their own products** (stock, prices, add, remove, upload a whole list).

**Added by the founder (20/12/2026):** **Product sync from the vendor's own system** — a vendor connects its Shopify shop (its public product list) or a spreadsheet link (Google Sheets, Excel or CSV); every morning new products, stock and price moves under 20% go live by themselves; bigger price moves and products no longer in their system wait for the vendor's OK. The vendor confirms the prices are what restaurants pay. Other systems (Square, QuickBooks, NetSuite, Revel, MarketMan) only when a vendor asks for one. The Shopify export upload keeps working as before.

**Added by the founder (20/12/2026):** **Activity** for MarketBVI admins — who uses the app, how often and what for (screens opened, actions, searches that found nothing; labels Hooked / Exploring / Gone quiet / Never came back; per kitchen and vendor). Internal only; other reporting and exports still wait for v2.

## Waits for v2 (do not build)
- **Stock counts** (quantities that go down with each order, synced with the vendor's system). For the trial, products are In stock / Running low / Out, set by the vendor or by the sync (founder 20/12).
- AI voice/text order assistant (E13)
- Charter yachts and villas (MarketBVI as seller, card checkout)
- Several departments ordering and merging (E3-9), vendor multi-store (E2-8)
- Pars / Fill to par, saved lists, Order again, standing orders, approvals and budgets
- Add-ons, extra-user billing, reporting, QuickBooks/Xero exports
- Today's catch (fishermen posting), WhatsApp ordering
- Native iOS/Android store apps (v1 is a mobile web app / PWA), offline queue beyond check-in
- Marketing website, Tortola customers, Jost Van Dyke, Anegada, inventory, MICROS

## Build order
1 → 2 → 3 → 4 → 5, each working end to end on **dummy data** before the next starts. Then: real login and roles, row-level security, card processor, bank file formats, go-live.

_Times changed by the founder on 11/12/2026: one standard ordering day for every vendor (order by 10 am the weekday before, Monday to Friday)._
