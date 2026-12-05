-- 0013 Invites (round-3 tests, 4/12): only roles that exist can be put on an invite (never admin), and roles that
-- see money or every kitchen are for one person: 1 use. (The app also keeps those to 2 days.)
alter table invites add constraint invites_role_known check (role in
  ('chef','bartender','purchasing','accounts','owner','receiver','vendor_admin','vendor_staff','order_desk','account_manager','driver'));
alter table invites add constraint invites_one_person check (
  role not in ('order_desk','account_manager','accounts','purchasing','owner','vendor_admin') or max_uses = 1);
