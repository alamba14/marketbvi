# Going live on Supabase + Vercel — setup steps

## Status (1/12/2026) — live at https://marketbvi.vercel.app
- Supabase project `MarketBVI` (looqraehnxlatvqfbjpd, us-west-2): tables + demo data loaded; founder account = admin.
- The app connects with its **own database login `marketbvi_app`** (not the owner password), through the Supabase pooler `aws-1-us-west-2.pooler.supabase.com` (newer projects use `aws-1-…`; `aws-0-…` gives "tenant/user not found"). `DATABASE_URL` holds the transaction-pooler address (6543), but `src/server/db.ts` connects to the **session pooler, port 5432**: the transaction pooler never answers postgres.js's Describe/Flush, which made every query with a text value hang (fixed 2/12). The login has `statement_timeout` and `idle_in_transaction_session_timeout` of 20 s. The login bypasses row-level security because the server checks every permission itself (src/server/permissions.ts).
- Vercel project `marketbvi` (team MBVI, Hobby) linked to GitHub: every push to `main` deploys. Production settings set: NEXT_PUBLIC_DATA_SOURCE, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, DATABASE_URL, CRON_SECRET. Previews run the demo.
- Scheduled job `marketbvi-due-jobs` (pg_cron + pg_net) calls `https://marketbvi.vercel.app/api/cron/due` every 5 min with a 30 s timeout. Use the short address: `marketbvi-mbvi.vercel.app` is behind Vercel's own login.
- Still to do by hand in the Supabase dashboard: turn off public sign-ups; set Site URL + `/reset` redirect (step 3).


About 30–45 minutes, once. Nothing here goes in chat or in the repo: keys and passwords live only in Supabase and Vercel.

## 1. Create the Supabase project
1. supabase.com → **New project**. Name: `marketbvi`. Region: **East US (North Virginia)** — closest to the BVI.
2. Choose a strong **database password** and keep it in your password manager (you need it in step 5).
3. Free plan is fine for the pilot (upgrade to Pro before go-live for daily backups).

## 2. Create the tables
1. Open the file **`supabase/setup_all.sql`** (on GitHub: open the file → click **Raw** → select all → copy). It holds all five table files plus the demo starting data.
2. Supabase → **SQL Editor** → **New query** → paste **the whole contents** (not the file name) → **Run**.
3. It should say "Success. No rows returned". Run it **once** only.

Check: Supabase → **Table Editor** → `products` should show 31 rows.

If it fails part-way and you need to start again: SQL Editor → run `drop schema public cascade; create schema public; grant all on schema public to postgres, anon, authenticated, service_role;` then run the file again. (Only on a fresh project with no real data.)

From now on these tables are frozen: changes go in a new `supabase/migrations/0006_…sql`.

## 3. Sign-in settings
Supabase → **Authentication**:
- **Sign In / Providers → Email**: keep Email on; turn **off** "Allow new users to sign up" (MarketBVI creates accounts at the setup visit).
- **URL Configuration**: Site URL = your Vercel address (step 5), e.g. `https://marketbvi.vercel.app`; add `https://marketbvi.vercel.app/reset` to Redirect URLs.

## 4. Create the first users and give them a role
Supabase → **Authentication → Users → Add user → Create new user**: email + password, tick **Auto confirm**.
Then **SQL Editor**, one line per role (a person can have several):

```sql
-- name shown in the app
update auth.users set raw_user_meta_data = raw_user_meta_data || '{"full_name":"Kay"}' where email = 'kay@marketbvi.com';

-- MarketBVI order desk
insert into memberships (user_id, role) select id, 'order_desk' from auth.users where email = 'kay@marketbvi.com';
-- a chef at Saba Rock
insert into memberships (user_id, property_id, role) select id, 'saba-rock', 'chef' from auth.users where email = 'chef@sabarock.com';
-- accounts at Saba Rock (approves the month-end payment)
insert into memberships (user_id, property_id, role) select id, 'saba-rock', 'accounts' from auth.users where email = 'accounts@sabarock.com';
-- RiteWay office
insert into memberships (user_id, vendor_id, role) select id, 'riteway', 'vendor_admin' from auth.users where email = 'orders@riteway.vg';
-- the contracted driver
insert into memberships (user_id, role) select id, 'driver' from auth.users where email = 'driver@marketbvi.com';
```

Roles: buyers `chef`, `purchasing`, `accounts`, `owner`, `receiver` · vendors `vendor_admin`, `vendor_staff` · MarketBVI `order_desk`, `account_manager`, `admin`, `driver`.

## 5. Put the app on Vercel
1. vercel.com → **Add New → Project** → import `alamba14/marketbvi` from GitHub.
2. **Environment Variables** (Production):
   | Name | Where to find it |
   |---|---|
   | `NEXT_PUBLIC_DATA_SOURCE` | `supabase` |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project settings → API → Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page → anon / publishable key |
   | `DATABASE_URL` | Supabase → **Connect** → **Transaction pooler** (port 6543) — paste your database password into it. The app switches it to the session pooler (5432) itself. |
   | `CRON_SECRET` | any long random string (e.g. from your password manager) |
3. Deploy. For Preview deployments you can leave `NEXT_PUBLIC_DATA_SOURCE` unset — previews then run the demo.

## 6. Check it works
Open the Vercel address → sign in as the order desk user → **Tonight** should load (empty). Sign in as the chef → Shop shows the 31 demo products → place an order → sign in as RiteWay → it's in **Today**.

Optional, for testing only — give every property the demo "working card" so card charges succeed (until the real processor is in):
```sql
insert into cards_on_file (property_id, brand, last4, token) select id, 'Visa', '4242', 'tok_demo_visa' from properties on conflict do nothing;
```

## 7. Scheduled jobs (9:30 rule, card charges, retries, 48 h check-in, weekly adjustments)
Every 5 minutes. Vercel's free plan only allows once a day, so Supabase runs it (free):
1. Supabase → **Database → Extensions**: enable `pg_cron` and `pg_net`.
2. SQL Editor (put in your address and CRON_SECRET):
```sql
select cron.schedule(
  'marketbvi-due-jobs', '*/5 * * * *',
  $$ select net.http_get(
       url := 'https://marketbvi.vercel.app/api/cron/due',
       headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
     ) $$
);
```
To stop it: `select cron.unschedule('marketbvi-due-jobs');`

## What's still mock on the real database
- **Card charges** use the demo processor until the card processor is chosen (payment link or US-bank processor). Don't onboard paying customers until that's swapped in.
- **Photos** are stored small inside the database for now; they move to Supabase Storage before the pilot.
- **2-step codes** for accounts, purchasing, vendor admin, order desk and driver: next step.

## Google sign-in (2/12)
- Google Cloud project **MarketBVI**, OAuth client (Web), redirect URI `https://looqraehnxlatvqfbjpd.supabase.co/auth/v1/callback`. Client ID and secret are only in Supabase → Authentication → Providers → Google.
- Supabase URL configuration: Site URL `https://marketbvi.vercel.app`; redirect URLs `/auth/callback` and `/reset`. Public email sign-up off.
- Anyone with a Google account can sign in, but sees nothing until an admin gives them a role in **Team → account menu → People and access** (`/team/people`, table `people`, migration 0006).


## Two-step codes (approvers and admins)
Approving a pay run, "I've sent it to the bank", changing the card, People and access and Catalog import need a
6-digit code from an authenticator app (Google or Microsoft Authenticator), once per sign-in. Each person sets it up
the first time the app asks. Supabase's authenticator-app codes (TOTP) are on by default; nothing to switch on.

**Someone lost or changed their phone:** Supabase → Authentication → Users → find them → remove their
authenticator factor (or ask Claude to do it). Next time they approve, the app walks them through setup again.


## Text alerts (Twilio)
The 5-minute job texts alerts (new orders, reminders, boxes on the way, problems, pay day) to everyone with a
phone in People and access. Until these three Vercel environment variables exist, alerts are only logged
(Account menu → Texts sent, marked "Not sent").

1. Create an account at twilio.com and upgrade it (trial accounts only text verified numbers).
2. Buy a phone number with SMS (a US +1 number works for texting +1 284 numbers; check Twilio's BVI pricing).
3. In Vercel → marketbvi → Settings → Environment Variables (Production), add:
   - `TWILIO_ACCOUNT_SID` (starts with AC)
   - `TWILIO_AUTH_TOKEN` (keep it secret: only in Vercel, never in chat or the repo)
   - `TWILIO_FROM` (the number, as +1…; or a Messaging Service SID starting with MG)
   - `TWILIO_WHATSAPP_FROM` (optional: the WhatsApp number, as +1…. For testing, Twilio's sandbox number +14155238886 — each tester first sends the sandbox's "join …" code from WhatsApp)
4. Redeploy, then Account menu → Texts sent → Send me a test text.

WhatsApp: needs a WhatsApp sender approved by Meta and approved message templates for messages sent first by
us. Until then keep people on Text.

### Replies (Messages inbox)
So replies reach the order desk (Messages tab), in the Twilio console set **"A message comes in"** to
`https://marketbvi.vercel.app/api/whatsapp/incoming`, HTTP POST, in two places:
- Messaging → Senders → WhatsApp senders → the +1 629 sender → Endpoint configuration (WhatsApp replies)
- Phone Numbers → Manage → Active numbers → +1 629 567 3819 → Messaging configuration (text replies)

Requests are accepted only with Twilio's signature (made with `TWILIO_AUTH_TOKEN`). If the app is ever reached
under another address, set `TWILIO_WEBHOOK_URL` in Vercel to the exact address Twilio calls.
