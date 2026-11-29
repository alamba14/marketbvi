-- Flow 2: vendor packs and confirms by 8 pm.

alter table order_lines
  add column change jsonb;            -- {kind: short|out|swap|price, ...}; null = as ordered

alter table vendor_orders
  add column heavy_boxes_packed int check (heavy_boxes_packed >= 0),
  add column new_day_offer date,
  add column vendor_note text not null default '',
  add column confirmed_at timestamptz,
  add column confirmed_by text,
  add column reminders int not null default 0,
  add constraint heavy_le_boxes check (heavy_boxes_packed is null or heavy_boxes_packed <= boxes_packed);

alter table vendor_orders
  add constraint vendor_order_status check (status in
    ('sent','confirmed','confirmed_with_changes','dropped','in_transit','handed_over','checked_in'));

-- Vendors may update only their own vendor orders and lines (confirmation).
create policy vendor_confirm on vendor_orders for update using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.vendor_id = vendor_orders.vendor_id)
);
create policy vendor_confirm_lines on order_lines for update using (
  exists (
    select 1 from vendor_orders vo join memberships m on m.vendor_id = vo.vendor_id
    where vo.id = order_lines.vendor_order_id and m.user_id = auth.uid()
  )
);
-- Order desk sees and acts on everything.
create policy team_all_vendor_orders on vendor_orders for all using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.role in ('order_desk','admin'))
);
