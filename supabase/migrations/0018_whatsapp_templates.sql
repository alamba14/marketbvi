-- 0018 WhatsApp templates (founder, 9/12). One Meta "utility" template per alert kind, created at Twilio from the
-- Texts sent screen. Its Twilio id (HX…) and Meta's answer are kept here; an approved template is used for
-- WhatsApp alerts, and until then WhatsApp alerts are tried as plain messages, then sent by text if refused.
create table if not exists whatsapp_templates (
  kind        text primary key,
  content_sid text not null,
  status      text not null default 'created', -- created | pending | approved | rejected | paused | error
  reason      text,
  updated_at  timestamptz not null default now()
);
alter table whatsapp_templates enable row level security; -- read only through the app's server
