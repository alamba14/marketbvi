-- 0029 (founder 20/12): Activity — who uses the app, how often, and what for.
-- One row per person, day (America/Tortola), kind and thing; repeat visits add to `hits`.
--   kind 'screen'      what = screen name ("Shop", "Today (vendor)")       written by the browser, ≤ once per 30 min
--   kind 'action'      what = the write call ("placeOrder", "confirm")     written by the server after it succeeds
--   kind 'search_none' what = search words that found no product            written by the browser
-- Only the server reads or writes it (admins see it on /team/activity): no access with the public key.
create table if not exists activity (
  user_id uuid not null,
  day date not null,
  kind text not null check (kind in ('screen', 'action', 'search_none')),
  what text not null check (length(what) between 1 and 80),
  hits integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  device text check (device in ('phone', 'computer')),
  standalone boolean not null default false,
  primary key (user_id, day, kind, what)
);
create index if not exists activity_day on activity (day);
alter table activity enable row level security;
revoke all on activity from anon, authenticated;
