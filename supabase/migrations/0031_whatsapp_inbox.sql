-- 0031 Messages inbox (founder, 20/12). Replies to the alert number (WhatsApp or text) come in through Twilio's
-- webhook (/api/whatsapp/incoming) and are kept here; the order desk reads them and answers from Messages.
-- One row per message, in or out. Read only through the app's server (no direct reads).
create table if not exists inbox_messages (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  direction     text not null check (direction in ('in', 'out')),
  channel       text not null check (channel in ('whatsapp', 'sms')),
  phone         text not null,                       -- the other person's number, as +1284…
  user_id       uuid references auth.users(id) on delete set null, -- who it is, when the number is someone's in People and access
  name          text,                                -- their name in the app, else their WhatsApp name
  body          text not null default '',
  media         jsonb not null default '[]'::jsonb,  -- [{ url, type }] at Twilio (shown through /api/messages/media)
  provider_id   text unique,                         -- Twilio's message id: the same webhook twice is saved once
  in_reply_to   bigint references alerts(id) on delete set null, -- the last alert this person got before writing
  sent_by       uuid references auth.users(id) on delete set null, -- out: who answered (null = the automatic reply)
  sent_by_name  text,
  status        text not null default 'received' check (status in ('received', 'sent', 'failed')),
  error         text,
  read_at       timestamptz                          -- in: when the order desk opened it
);
create index if not exists inbox_messages_phone on inbox_messages (phone, created_at desc);
create index if not exists inbox_messages_unread on inbox_messages (created_at) where direction = 'in' and read_at is null;
alter table inbox_messages enable row level security;
