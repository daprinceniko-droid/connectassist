-- ConnectAssist v5 migration (account-specific color palettes).
-- Paste into Supabase -> SQL Editor and click Run. Safe to run more than once.

create table if not exists user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  palette_id text not null default '0'
);

alter table user_preferences enable row level security;
drop policy if exists "users manage own preferences" on user_preferences;
create policy "users manage own preferences" on user_preferences
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
