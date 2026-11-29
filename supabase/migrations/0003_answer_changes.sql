-- Flow 3: the chef answers each change by 9:30 pm, or the 9:30 rule does.

alter table order_lines
  add column answer jsonb,            -- {choice, by, at, auto?, elsewhere?}
  add column added_for text references order_lines(id);   -- "Find elsewhere" top-up line → original short line

alter table vendor_orders
  add column new_day_answer jsonb;    -- {choice: accept|remove, by, at, auto?}

alter table vendor_orders drop constraint vendor_order_status;
alter table vendor_orders add constraint vendor_order_status check (status in
  ('sent','confirmed','confirmed_with_changes','dropped','in_transit','handed_over','checked_in','removed'));

-- Buyers may answer changes on their own property's lines.
create policy buyer_answer_lines on order_lines for update using (
  exists (
    select 1 from vendor_orders vo join memberships m on m.property_id = vo.property_id
    where vo.id = order_lines.vendor_order_id and m.user_id = auth.uid()
  )
);

-- The 9:30 rule runs as a scheduled job (pg_cron / Supabase scheduled function) every 5 minutes:
-- answer every pending change whose vendor order's delivery_date - 1 day at 21:30 Tortola has passed.
