-- 0011 (4/12, after the role tests)
-- 1. A phone for each hotel/restaurant's boat or receiving desk: the driver calls it from Gun Creek.
alter table properties add column phone text;

-- 2. "Poor quality" as a check-in problem (bruised or overripe produce).
alter table check_in_lines drop constraint check_in_lines_reason_check;
alter table check_in_lines add constraint check_in_lines_reason_check
  check (reason in ('short','damaged','wrong_item','expired','too_warm','not_received','poor_quality'));

-- 3. Reset someone's two-step code (lost or new phone), for MarketBVI admins in People and access.
--    Runs as the owner; only the app's own login may call it (never anon/authenticated through the API).
create or replace function public.reset_two_step(target uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from auth.mfa_factors where user_id = target;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.reset_two_step(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke execute on function public.reset_two_step(uuid) from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke execute on function public.reset_two_step(uuid) from authenticated'; end if;
  if exists (select 1 from pg_roles where rolname = 'marketbvi_app') then execute 'grant execute on function public.reset_two_step(uuid) to marketbvi_app'; end if;
end $$;
