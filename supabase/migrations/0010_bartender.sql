-- 0010 Bartender: a buyer role like chef (orders anything, answers changes, checks in), for the bar.
alter table memberships drop constraint memberships_role_check;
alter table memberships add constraint memberships_role_check check (role in
  ('chef','bartender','purchasing','accounts','owner','receiver','vendor_admin','vendor_staff','order_desk','account_manager','driver','admin'));
alter table memberships drop constraint memberships_check;
alter table memberships add constraint memberships_check check (
  (role in ('chef','bartender','purchasing','accounts','owner','receiver') and property_id is not null and vendor_id is null) or
  (role in ('vendor_admin','vendor_staff') and vendor_id is not null and property_id is null) or
  (role in ('order_desk','account_manager','driver','admin') and property_id is null and vendor_id is null)
);
