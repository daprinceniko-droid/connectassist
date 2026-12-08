-- ConnectAssist v8 migration (contact websites).
-- Paste into Supabase -> SQL Editor and click Run. Safe to run more than once.

alter table public.contacts
  add column if not exists website text not null default '';
