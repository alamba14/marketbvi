# CLAUDE.md — rules for every session on MarketBVI

Read `docs/SCOPE.md` first. It is locked. If a request isn't one of the 5 core flows, say so and park it in the "Waits for v2" list instead of building it.

## Stack (do not change without the founder saying so)
- **Next.js 15** (App Router, TypeScript strict, React 19) — mobile-first web app, later a PWA
- **Tailwind CSS v4** — theme tokens in `src/app/globals.css`
- **Supabase** (Postgres, Auth, Storage, RLS) — schema in `supabase/migrations/`
- **Vercel** for hosting (preview per branch, production from `main`)
- **zustand** for client state; **vitest** for tests
- No other UI kits, ORMs, state libraries or CSS frameworks. Ask before adding any dependency.

## Structure
```
docs/SCOPE.md                 the locked one-pager
src/domain/                   pure business logic, no React, no I/O — fully unit-tested
  types.ts                    the data model (mirrors supabase/migrations)
  money.ts                    every fee calculation
  planner.ts                  delivery day + route planning
  dates.ts                    America/Tortola dates, cutoffs, "Tuesday 26/11" format
  settings.ts                 fee + planner settings (values, never hard-coded elsewhere)
src/data/                     the only place that reads or writes data
  repo.ts                     MarketRepo interface — UI talks to this, nothing else
  core/service.ts             ALL business logic behind MarketRepo (one unit of work per command)
  core/store.ts               Store interface: load snapshot → commit changed rows
  core/cardProcessor.ts       card processor interface (processor not chosen yet)
  mock/                       browser store + seed data + mock processor (the demo)
  supabase/                   Postgres store (pgStore.ts) + row mappings (rows.ts) + PGlite test db (testDb.ts)
  http/httpRepo.ts            browser repo for the real database: calls /api/repo/<method>
src/server/                   server only: permissions.ts (who may call what — the table to review),
                              handler.ts (permission → actor → service → redaction), db.ts, context.ts
src/app/api/                  repo/[method] (all data), me (who am I), cron/due (scheduled jobs)
src/lib/supabase.ts           Supabase clients + dataSource ("mock" | "supabase")
src/state/                    client state: demo session, carts (zustand), useRepo hook
src/components/               shared UI (ui.tsx primitives, BottomTabs, ProductIcon …)
src/components/demo/          demo-only controls (demo sign-in, demo cards) — shown only when dataSource is "mock" —
                              and the walkthrough on real screens (tour.ts, TourBar: example data in this browser only,
                              via activeSource()); the only UI allowed to import src/data/mock
src/app/                      routes: / (demo sign-in), /buyer/*, /vendor/*, /team/* (later)
supabase/migrations/          numbered SQL files, never edit an applied one — add a new one
supabase/seed.sql             generated: npm run db:seed-sql (from src/data/mock/seed.ts)
supabase/setup_all.sql        generated: npm run db:setup-sql (migrations + seed, pasted once into Supabase)
```

## Rules the code must keep
1. **The buyer never chooses a route.** Only the day. Routes come from `planner.ts`.
2. **Fees are settings.** Every rate, minimum, threshold and per-box price lives in `settings.ts` (later the `fee_settings` table). Never type a fee number in a component.
3. **Money math only in `money.ts`.** Round to the cent per order, then sum. Every change to it needs a test; `money.test.ts` must keep the brief's worked example ($2,000 → $505.08) passing.
4. **No markups.** Buyers see the vendor's price. Nothing (including AI later) sets prices.
5. **UI never imports from `src/data/mock` directly** — only through `getRepo()` in `src/data/repo.ts`, so mock → Supabase is a one-line swap. New behaviour goes in `src/data/core/service.ts` (never in a store), so the demo and Supabase can't diverge.
6. **Each customer sees only its own data.** Vendors see only their own orders. Enforced on the server in `src/server/permissions.ts` for every call (with tests), and by RLS in Postgres for direct reads. A new MarketRepo method needs a rule there (TypeScript won't compile without one). The server sets who acted — never trust the actor sent by the browser.
7. **Everything that changes an order is logged** (`OrderEvent`) — who, on whose behalf, when.
8. **Dates:** America/Tortola (UTC−4, no DST), shown as weekday + dd/mm ("Tuesday 26/11"). Use `dates.ts`, never `toLocaleDateString` ad hoc.

## Design
- Palette: sea `#E6EFEC`, sand `#EFE5CC`, ink `#12343B` (text), palm `#1E4D3A` (primary), mango `#F2A33A` (moving / due soon), coral `#B5472B` (late, mismatch, error).
- Fonts: Bricolage Grotesque (headings, big numbers), Figtree (everything else).
- Sentence case. Plain English. Big tap targets (min 44 px). **One main button per screen.** Common actions in ≤ 3 taps.
- Mobile first: design at 390 px wide, content max-width `max-w-md`.

## Naming
- Files: kebab-case for components dirs, `camelCase.ts` for modules; React components PascalCase.
- DB: snake_case tables and columns, plural tables (`vendor_orders`). TS types: PascalCase singular (`VendorOrder`).
- Order numbers `MB-####`, draft ids `D-###`.

## Do not touch
- `supabase/migrations/*` already applied → add a new migration instead. (0001–0017 are applied to the live Supabase project and frozen; 0018 (WhatsApp templates) waits for the founder's OK, then deploy; the next change after it is 0019. All migrations are applied to a fresh PGlite Postgres in every test run.)
- `src/domain/money.ts` formulas without a matching test change and a note in the PR.
- `docs/SCOPE.md` without the founder.
- Never commit `.env*`, keys or real bank details. Never put card numbers anywhere — the card processor's hosted page handles them.

## Working style
- Build **one flow at a time**, end to end on dummy data, before starting the next. Current flow: see the top of `docs/PROGRESS.md`.
- Before finishing: `npm run typecheck && npm test && npm run build` must pass. `npm test` includes the migrations and a full month of all five flows on a real Postgres (PGlite), compared row for row with the demo store.
- Keep `docs/PROGRESS.md` updated: what's done, what's next, open questions.
