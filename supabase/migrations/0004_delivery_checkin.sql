-- Flow 4: box count chain, problems, check-in and credit requests.

create table box_checkpoints (
  id              bigint generated always as identity primary key,
  vendor_order_id text not null references vendor_orders(id) on delete cascade,
  stage           text not null check (stage in ('dropped','departed','collected','handed_over')),
  count           int  not null check (count between 0 and 999),
  at              timestamptz not null default now(),
  recorded_by     text not null,
  receiver        text,
  photo_path      text,               -- Supabase Storage object (~300 KB JPEG)
  temp_f          numeric(5,1),
  unique (vendor_order_id, stage)
);

create table check_ins (
  vendor_order_id text primary key references vendor_orders(id) on delete cascade,
  at        timestamptz not null default now(),
  recorded_by text not null,
  signed_by text not null,
  boxes     int  not null check (boxes between 0 and 999),
  temp_f    numeric(5,1),
  auto      boolean not null default false
);

create table check_in_lines (
  vendor_order_id text not null references check_ins(vendor_order_id) on delete cascade,
  line_id   text not null references order_lines(id),
  result    text not null check (result in ('ok','problem')),
  reason    text check (reason in ('short','damaged','wrong_item','expired','too_warm','not_received')),
  qty       numeric(10,2),
  note      text,
  photo_path text,
  primary key (vendor_order_id, line_id),
  check (result = 'ok' or (reason is not null and qty > 0)),
  check (result = 'ok' or reason = 'short' or photo_path is not null)
);

create table credit_requests (
  id              text primary key,
  vendor_order_id text not null references vendor_orders(id) on delete cascade,
  line_id         text not null references order_lines(id),
  reason          text not null,
  qty             numeric(10,2) not null,
  amount          numeric(12,2) not null,
  note            text,
  photo_path      text,
  status          text not null default 'requested' check (status in ('requested','approved','disputed')),
  requested_at    timestamptz not null default now(),
  decided_at      timestamptz,
  decided_by      text,
  dispute_reason  text
);

create table problems (
  id              text primary key,
  kind            text not null check (kind in ('count_off','no_boat')),
  order_id        text not null references orders(id) on delete cascade,
  vendor_order_id text references vendor_orders(id),
  property_id     text not null references properties(id),
  stage           text,
  expected        int,
  got             int,
  text            text not null,
  created_at      timestamptz not null default now(),
  due_by          timestamptz not null,       -- created_at + 4 h
  status          text not null default 'open' check (status in ('open','sorted')),
  sorted_by       text,
  sorted_at       timestamptz,
  resolution      text
);

alter table box_checkpoints enable row level security;
alter table check_ins       enable row level security;
alter table check_in_lines  enable row level security;
alter table credit_requests enable row level security;
alter table problems        enable row level security;

-- Vendors insert only their own drops; drivers and the order desk the rest (role check).
create policy vendor_drop on box_checkpoints for insert with check (
  stage = 'dropped' and exists (
    select 1 from vendor_orders vo join memberships m on m.vendor_id = vo.vendor_id
    where vo.id = box_checkpoints.vendor_order_id and m.user_id = auth.uid())
);
create policy team_checkpoints on box_checkpoints for all using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.role in ('order_desk','admin','driver'))
);
create policy team_problems on problems for all using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.role in ('order_desk','admin'))
);
-- Scheduled job: every 15 min, auto-accept check-ins 48 h after hand-over / arrival.
