-- 0033 Trial readiness (QA 25/12).
-- 1. Direct reads with the public key (signed in) no longer see vendors' bank details, order email addresses,
--    kitchens' customer numbers, or a second sign-off still waiting (confirm_draft). The app itself reads through
--    the server and is not affected; the browser never reads these tables directly.
--    Postgres only hides a column if the table-wide SELECT goes, so: take it away, give back every other column.
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'vendors'
     and column_name not in ('account_encrypted', 'bank_name', 'account_last4', 'order_email', 'order_cc', 'customer_numbers');
  execute 'revoke select on public.vendors from authenticated';
  execute format('grant select (%s) on public.vendors to authenticated', cols);

  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'vendor_orders' and column_name <> 'confirm_draft';
  execute 'revoke select on public.vendor_orders from authenticated';
  execute format('grant select (%s) on public.vendor_orders to authenticated', cols);
end $$;

-- 2. Customer numbers saved from vendor setup were stored as a JSON string ("{\"ikigai\":\"B179\"}") instead of
--    an object. Unwrap them (setup now saves the object).
update vendors set customer_numbers = (customer_numbers #>> '{}')::jsonb where jsonb_typeof(customer_numbers) = 'string';

-- 3. Product sync memory: products the vendor chose to keep although they're not in their shop (not asked again
--    every morning), and products the sync itself marked "Out" (so only those come back in stock by themselves;
--    a "Running low" or "Out" set by hand stays).
alter table vendor_syncs add column if not exists kept_ids text[] not null default '{}';
alter table vendor_syncs add column if not exists sync_out_ids text[] not null default '{}';
