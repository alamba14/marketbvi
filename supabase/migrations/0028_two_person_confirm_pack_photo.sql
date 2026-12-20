-- 0028 (founder 20/12, Sea World meeting):
-- • A vendor can ask for two sign-offs: one person confirms (quantities, boxes, packing photo), a second person
--   approves before the order counts as confirmed. The first sign-off waits in vendor_orders.confirm_draft.
-- • An optional photo of the packed boxes, taken when the vendor confirms (packer → driver handover).
alter table vendors add column if not exists two_person_confirm boolean not null default false;
alter table vendor_orders add column if not exists confirm_draft jsonb;
alter table vendor_orders add column if not exists pack_photo text;

-- Sea World (Mr Fish): Tony and JR both sign off each order.
update vendors set two_person_confirm = true where id = 'mr-fish';
