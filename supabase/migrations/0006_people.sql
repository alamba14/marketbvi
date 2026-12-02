-- 0006 People: everyone who has signed in (Google or email), so the order desk can
-- give them access. A row is written by the server on each sign-in; access itself
-- stays in memberships. Only MarketBVI admins see this table directly.
create table people (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  name        text not null,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);
create index people_last_seen on people (last_seen desc);

-- Is the signed-in user a MarketBVI admin? Security definer so policies on
-- memberships can ask without recursing into memberships' own policies.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.user_id = auth.uid() and m.role = 'admin')
$$;

alter table people enable row level security;
create policy people_self on people for select using (user_id = auth.uid());
create policy people_admin on people for all using (public.is_admin());

-- memberships had RLS on but no policies, so the other tables' policies (which look up
-- the caller's memberships) could never match a real user. Each user may read their own
-- memberships; admins manage everyone's. The server still checks every call itself.
create policy memberships_self on memberships for select using (user_id = auth.uid());
create policy memberships_admin on memberships for all using (public.is_admin());
