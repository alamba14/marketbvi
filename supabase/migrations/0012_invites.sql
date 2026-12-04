-- 0012 QR invites (founder, 4/12): an admin shows a QR code; the person scans it, signs in with Google and
-- gets the role on the invite (a hotel/restaurant, a vendor, the driver or the order desk). Never admin.
create table invites (
  code        text primary key,                       -- random, in the QR link /join/<code>
  role        text not null check (role <> 'admin'),
  property_id text references properties(id),
  vendor_id   text references vendors(id),
  label       text,                                   -- who it's for, e.g. "Chef Marco"
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  max_uses    integer not null default 1 check (max_uses between 1 and 50),
  uses        integer not null default 0,
  revoked     boolean not null default false
);
alter table invites enable row level security;
create policy invites_admin on invites for select using (public.is_admin());
