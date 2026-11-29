-- Flow 5: MarketBVI card charges and the month-end pay run (goods paid buyer → vendor by bank).

alter table properties
  add column pay_day_of_month smallint not null default 5 check (pay_day_of_month between 1 and 28),
  add column approver text,
  add column backup_approver text,
  add column bank text;

-- Vendor bank details: encrypted at rest (pgsodium / Vault), only ever shown masked.
alter table vendors
  add column bank_name text,
  add column account_encrypted bytea,
  add column account_last4 text;

-- Card on file = a processor token. No card number ever reaches our database.
create table cards_on_file (
  property_id text primary key references properties(id),
  brand       text not null,
  last4       text not null,
  token       text not null,
  updated_at  timestamptz not null default now()
);

create table card_charges (
  id              text primary key,
  property_id     text not null references properties(id),
  kind            text not null check (kind in ('order','adjustment')),
  order_id        text references orders(id),
  delivery_date   date,
  week_of         date,
  covers          jsonb,                 -- adjustment: [{order_id, delivery_date, service_delta}]
  service         numeric(12,2) not null,
  gun_creek       numeric(12,2) not null default 0,
  freight         numeric(12,2) not null default 0,
  card_fee        numeric(12,2) not null,
  amount          numeric(12,2) not null, -- negative = refund
  status          text not null check (status in ('pending','charged','failed','refunded')),
  attempts        int not null default 0,
  last_attempt_at timestamptz not null,
  first_failed_at timestamptz,
  card            text,
  processor_ref   text,
  fail_reason     text,
  unique (kind, order_id, delivery_date)  -- one order charge per order-day
);

alter table credit_requests drop constraint credit_requests_status_check;
alter table credit_requests add constraint credit_requests_status_check
  check (status in ('requested','approved','disputed','rejected'));

create table payment_runs (
  id          text primary key,            -- PR-<property>-<yyyy-mm>
  property_id text not null references properties(id),
  month       text not null,               -- yyyy-mm
  pay_date    date not null,
  approved_at timestamptz not null,
  approved_by text not null,
  sent_at     timestamptz,
  sent_by     text,
  total       numeric(12,2) not null,
  unique (property_id, month)
);

create table payment_lines (
  run_id      text not null references payment_runs(id) on delete cascade,
  vendor_id   text not null references vendors(id),
  invoices    jsonb not null,              -- [{vendor_order_id, amount}]
  credits     jsonb not null,
  held        jsonb not null,              -- credits still requested / disputed
  released    jsonb not null,              -- held earlier, since rejected → paid now
  total       numeric(12,2) not null,
  received_at timestamptz,
  received_by text,
  primary key (run_id, vendor_id)
);

alter table cards_on_file enable row level security;
alter table card_charges  enable row level security;
alter table payment_runs  enable row level security;
alter table payment_lines enable row level security;

-- Buyers (accounts role) see their own charges and runs; vendors see only their own payment line.
create policy buyer_charges on card_charges for select using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.property_id = card_charges.property_id)
);
create policy buyer_runs on payment_runs for select using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.property_id = payment_runs.property_id)
);
create policy vendor_lines on payment_lines for select using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.vendor_id = payment_lines.vendor_id)
);
-- Approving a run requires the accounts / purchasing role and a fresh 2-step code (enforced in the API).
-- Scheduled jobs: charge order-days at 9:30 pm; retry failed charges every 24 h; weekly adjustments Mondays 6 am.
