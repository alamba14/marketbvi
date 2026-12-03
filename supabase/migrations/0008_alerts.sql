-- 0008 Text alerts (founder, 3/12: in v1). Each person can have a phone and a way to be texted;
-- the 5-minute job texts what's due (src/domain/alerts.ts) and keeps a log of every text.
alter table people
  add column phone text,
  add column alert_channel text not null default 'sms' check (alert_channel in ('sms', 'whatsapp', 'off'));

-- One row per thing someone was told about (e.g. "new_order:MB-3001-RW"): never texted twice.
create table alert_keys (
  key        text primary key,
  created_at timestamptz not null default now()
);

-- Every text: sent, failed (with the reason), or "off" (texts not set up yet / person over the daily cap).
create table alerts (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  kind        text not null,
  keys        text[] not null,
  user_id     uuid references auth.users(id) on delete set null,
  name        text not null,
  phone       text not null,
  channel     text not null,
  body        text not null,
  status      text not null check (status in ('sent', 'failed', 'off')),
  error       text,
  provider_id text
);
create index alerts_created on alerts (created_at desc);
create index alerts_user_day on alerts (user_id, created_at);

alter table alert_keys enable row level security;
alter table alerts enable row level security;
create policy alerts_admin on alerts for select using (public.is_admin());
create policy alerts_self on alerts for select using (user_id = auth.uid());
