-- ConnectAssist v6 migration (Team data isolation).
-- Paste into Supabase -> SQL Editor and click Run. Safe to run more than once.

create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists team_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  team_id uuid not null references teams(id) on delete restrict,
  created_at timestamptz not null default now()
);

insert into teams (name) values ('The Hague'), ('Amsterdam')
on conflict (name) do nothing;

create or replace function current_team_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select team_id from public.team_members where user_id = auth.uid()
$$;

alter table contacts add column if not exists team_id uuid references teams(id);
alter table events add column if not exists team_id uuid references teams(id);
alter table floor_plan_presets add column if not exists team_id uuid references teams(id);

update contacts set team_id = (select id from teams where name = 'The Hague') where team_id is null;
update events set team_id = (select id from teams where name = 'The Hague') where team_id is null;
update floor_plan_presets set team_id = (select id from teams where name = 'The Hague') where team_id is null;

alter table contacts alter column team_id set default public.current_team_id();
alter table contacts alter column team_id set not null;
alter table events alter column team_id set default public.current_team_id();
alter table events alter column team_id set not null;
alter table floor_plan_presets alter column team_id set default public.current_team_id();
alter table floor_plan_presets alter column team_id set not null;

create index if not exists contacts_team_idx on contacts (team_id);
create index if not exists events_team_idx on events (team_id);
create index if not exists floor_plan_presets_team_idx on floor_plan_presets (team_id);

alter table teams enable row level security;
alter table team_members enable row level security;
alter table contacts enable row level security;
alter table events enable row level security;
alter table floor_plan_presets enable row level security;

drop policy if exists "team full access" on contacts;
drop policy if exists "team full access" on events;
drop policy if exists "team full access" on floor_plan_presets;
drop policy if exists "members read their team" on teams;
drop policy if exists "users read own team assignment" on team_members;
drop policy if exists "team members access" on contacts;
drop policy if exists "team members access" on events;
drop policy if exists "team members access" on floor_plan_presets;

create policy "members read their team" on teams for select to authenticated
  using (id = (select public.current_team_id()));
create policy "users read own team assignment" on team_members for select to authenticated
  using (user_id = auth.uid());
create policy "team members access" on contacts for all to authenticated
  using (team_id = (select public.current_team_id()))
  with check (team_id = (select public.current_team_id()));
create policy "team members access" on events for all to authenticated
  using (team_id = (select public.current_team_id()))
  with check (team_id = (select public.current_team_id()));
create policy "team members access" on floor_plan_presets for all to authenticated
  using (team_id = (select public.current_team_id()))
  with check (team_id = (select public.current_team_id()));

create table if not exists user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  palette_id text not null default '0'
);
alter table user_preferences enable row level security;
drop policy if exists "users manage own preferences" on user_preferences;
create policy "users manage own preferences" on user_preferences for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Assign only approved accounts after creating them in Supabase Auth.
-- Leave accounts out of this mapping until their Team is confirmed:
-- insert into team_members (user_id, team_id)
-- select id, (select id from teams where name = 'Amsterdam')
-- from auth.users where email in ('person@example.com', 'another@example.com')
-- on conflict (user_id) do update set team_id = excluded.team_id;
