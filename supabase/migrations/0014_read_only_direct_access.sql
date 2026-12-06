-- 0014 Security review (6/12): the browser never writes to tables directly — every change goes through the
-- server (/api/repo → permissions → service, logged as an OrderEvent) with the app's own login. Direct access
-- with the public key is therefore READ ONLY, and only what each person's memberships allow (RLS).
-- Before this, some early write policies let a signed-in vendor or kitchen member change order lines or
-- vendor orders straight through the database API, skipping the server's rules and the order log.

-- 1. No direct writes for the public key (signed out or signed in), now or for tables added later.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;
-- Signed-out visitors read nothing.
revoke select on all tables in schema public from anon;
alter default privileges in schema public revoke select on tables from anon;

-- 2. Write policies go; the "ALL" policies become read-only.
drop policy if exists vendor_drop on box_checkpoints;
drop policy if exists vendor_confirm_lines on order_lines;
drop policy if exists buyer_answer_lines on order_lines;
drop policy if exists vendor_confirm on vendor_orders;

drop policy if exists team_checkpoints on box_checkpoints;
create policy team_checkpoints on box_checkpoints for select using (exists (
  select 1 from memberships m where m.user_id = auth.uid() and m.role in ('order_desk', 'admin', 'driver')));
drop policy if exists team_all_vendor_orders on vendor_orders;
create policy team_all_vendor_orders on vendor_orders for select using (exists (
  select 1 from memberships m where m.user_id = auth.uid() and m.role in ('order_desk', 'admin')));
drop policy if exists team_problems on problems;
create policy team_problems on problems for select using (exists (
  select 1 from memberships m where m.user_id = auth.uid() and m.role in ('order_desk', 'admin')));
drop policy if exists memberships_admin on memberships;
create policy memberships_admin on memberships for select using (is_admin());
drop policy if exists people_admin on people;
create policy people_admin on people for select using (is_admin());

-- 3. Functions: signed-out visitors can't call them.
revoke execute on function public.is_admin() from anon, public;
grant execute on function public.is_admin() to authenticated;
do $$ begin
  if exists (select 1 from pg_proc where proname = 'rls_auto_enable' and pronamespace = 'public'::regnamespace) then
    execute 'revoke execute on function public.rls_auto_enable() from anon, authenticated, public';
  end if;
end $$;
