-- 0034 Personal invite links (founder 26/12): MarketBVI fills in the person's name (label), WhatsApp (phone) and
-- email before sending the link, so they only choose a password (or tap Google) when they open it.
alter table invites add column if not exists email text;
