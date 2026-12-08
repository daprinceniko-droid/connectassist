-- ConnectAssist v7 migration (Team-shared contact categories).
-- Paste into Supabase -> SQL Editor and click Run. Safe to run more than once.

create table if not exists contact_categories (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.current_team_id() references teams(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create unique index if not exists contact_categories_team_name_idx
  on contact_categories (team_id, lower(name));

alter table contact_categories enable row level security;
drop policy if exists "team members read contact categories" on contact_categories;
drop policy if exists "team members add contact categories" on contact_categories;

create policy "team members read contact categories" on contact_categories for select to authenticated
  using (team_id = (select public.current_team_id()));
create policy "team members add contact categories" on contact_categories for insert to authenticated
  with check (team_id = (select public.current_team_id()));
