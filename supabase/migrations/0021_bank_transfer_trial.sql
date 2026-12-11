-- 0021 · Trial without card processing (founder, 11/12/2026). MarketBVI's charges are still worked out and recorded
-- exactly as before, but nothing goes on a card: each one is "owed" (to pay MarketBVI by bank transfer) until the
-- order desk records the transfer ("paid", with its reference). paySettings.collectBy switches back to cards later.

alter table card_charges drop constraint card_charges_status_check;
alter table card_charges add constraint card_charges_status_check
  check (status in ('pending','charged','failed','refunded','owed','paid'));

alter table card_charges add column paid_at timestamptz;
alter table card_charges add column paid_ref text;   -- the bank transfer reference
alter table card_charges add column paid_by text;    -- who at the order desk recorded it
