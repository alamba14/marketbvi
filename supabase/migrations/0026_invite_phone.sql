-- 0026 Invites carry the person's phone for alerts (founder 18/12): set up a vendor's manager in one meeting.
-- When the invite is used, the phone goes on their profile with WhatsApp alerts on.
alter table invites add column if not exists phone text;
