-- ConnectAssist schema. Safe to re-run: paste the whole file into Supabase → SQL Editor and click Run.
create extension if not exists pgcrypto;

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

create table if not exists contacts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.current_team_id() references teams(id),
  name text not null,
  category text not null,
  speciality text not null default '',
  email text not null default '',
  phone text not null default '',
  website text not null default '',
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.current_team_id() references teams(id),
  name text not null,
  date date not null,
  time text not null default '18:00',
  end_date date,
  end_time text,
  room text not null default '',
  type text not null,
  expected_guests int,
  signup_count int,
  actual_guests int,
  rating text,
  reflection text not null default '',
  notes text not null default '',
  food_beverage text not null default '',
  booked_by text not null default '',
  series_id uuid,
  repeat_rule text,
  cover_url text,
  needs_floor_plan boolean not null default true,
  floor_plan jsonb,
  floor_plans jsonb not null default '[]',
  staff_count int,
  schedule jsonb not null default '[]',
  todos jsonb not null default '[]',
  contact_ids uuid[] not null default '{}',
  share_token text unique,
  guest_survey_token text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists events_guest_survey_token_idx
  on events (guest_survey_token) where guest_survey_token is not null;

create table if not exists event_guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  team_id uuid not null default public.current_team_id() references teams(id) on delete cascade,
  name text not null default '',
  email text not null,
  survey_rating int check (survey_rating between 1 and 5),
  meaningful_connection boolean,
  registered_at timestamptz not null default now(),
  surveyed_at timestamptz,
  unique (event_id, email)
);
-- v2 columns for projects created before the BEO update (safe to re-run)
alter table events add column if not exists end_date date;
alter table events add column if not exists end_time text;
alter table events add column if not exists food_beverage text not null default '';
alter table events add column if not exists booked_by text not null default '';
alter table events add column if not exists series_id uuid;
alter table events add column if not exists repeat_rule text;
alter table events add column if not exists signup_count int;
alter table events add column if not exists floor_plans jsonb not null default '[]';
alter table events add column if not exists guest_survey_token text;
alter table contacts add column if not exists team_id uuid references teams(id);
alter table events add column if not exists team_id uuid references teams(id);
create index if not exists events_series_idx on events (series_id);
create index if not exists events_date_idx on events (date desc);

create table if not exists floor_plan_presets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.current_team_id() references teams(id),
  name text not null,
  room text not null,
  items jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table if not exists contact_categories (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.current_team_id() references teams(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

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
create index if not exists event_guests_team_idx on event_guests (team_id);
create index if not exists event_guests_event_idx on event_guests (event_id);
create index if not exists floor_plan_presets_team_idx on floor_plan_presets (team_id);
create unique index if not exists contact_categories_team_name_idx on contact_categories (team_id, lower(name));

create table if not exists user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  palette_id text not null default '0'
);

-- Team data is visible only to authenticated members assigned to that Team.
alter table teams enable row level security;
alter table team_members enable row level security;
alter table contacts enable row level security;
alter table events enable row level security;
alter table event_guests enable row level security;
alter table floor_plan_presets enable row level security;
alter table contact_categories enable row level security;
alter table user_preferences enable row level security;
drop policy if exists "team full access" on contacts;
drop policy if exists "team full access" on events;
drop policy if exists "team full access" on floor_plan_presets;
drop policy if exists "members read their team" on teams;
drop policy if exists "users read own team assignment" on team_members;
drop policy if exists "team members access" on contacts;
drop policy if exists "team members access" on events;
drop policy if exists "team members access" on event_guests;
drop policy if exists "team members access" on floor_plan_presets;
drop policy if exists "team members read contact categories" on contact_categories;
drop policy if exists "team members add contact categories" on contact_categories;
drop policy if exists "team members remove unused contact categories" on contact_categories;
drop policy if exists "users manage own preferences" on user_preferences;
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
create policy "team members access" on event_guests for all to authenticated
  using (
    team_id = (select public.current_team_id())
    and exists (
      select 1 from public.events e
      where e.id = event_guests.event_id and e.team_id = (select public.current_team_id())
    )
  )
  with check (
    team_id = (select public.current_team_id())
    and exists (
      select 1 from public.events e
      where e.id = event_guests.event_id and e.team_id = (select public.current_team_id())
    )
  );
create policy "team members access" on floor_plan_presets for all to authenticated
  using (team_id = (select public.current_team_id()))
  with check (team_id = (select public.current_team_id()));
create policy "team members read contact categories" on contact_categories for select to authenticated
  using (team_id = (select public.current_team_id()));
create policy "team members add contact categories" on contact_categories for insert to authenticated
  with check (team_id = (select public.current_team_id()));
create policy "team members remove unused contact categories" on contact_categories for delete to authenticated
  using (
    team_id = (select public.current_team_id())
    and not exists (
      select 1 from public.contacts
      where contacts.team_id = contact_categories.team_id
        and lower(contacts.category) = lower(contact_categories.name)
    )
  );
create policy "users manage own preferences" on user_preferences for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- GDPR: deleting a contact also removes it from every event that referenced it.
create or replace function scrub_deleted_contact() returns trigger language plpgsql as $$
begin
  update events set contact_ids = array_remove(contact_ids, old.id) where old.id = any(contact_ids);
  return old;
end $$;
drop trigger if exists contact_deleted on contacts;
create trigger contact_deleted before delete on contacts for each row execute function scrub_deleted_contact();

-- Public, read-only share link: anyone with the secret token sees ONE rundown.
-- Contact names + categories only (no emails/phones), no reflection/rating.
create or replace function get_shared_event(p_token text) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'name', e.name, 'date', e.date, 'time', e.time, 'endDate', e.end_date, 'endTime', e.end_time, 'bookedBy', e.booked_by, 'foodBeverage', e.food_beverage,
    'room', e.room, 'type', e.type,
    'expectedGuests', e.expected_guests, 'notes', e.notes, 'needsFloorPlan', e.needs_floor_plan,
    'schedule', e.schedule,
    'floorPlan', case when e.needs_floor_plan then coalesce(e.floor_plans->0, e.floor_plan) else null end,
    'floorPlans', case when e.needs_floor_plan then coalesce(nullif(e.floor_plans, '[]'::jsonb), case when e.floor_plan is null then '[]'::jsonb else jsonb_build_array(e.floor_plan) end) else '[]'::jsonb end,
    'contacts', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'category', c.category))
                          from contacts c where c.id = any(e.contact_ids)), '[]'::jsonb)
  ) from events e where e.share_token = p_token and p_token is not null and length(p_token) >= 12;
$$;
revoke all on function get_shared_event(text) from public;
grant execute on function get_shared_event(text) to anon, authenticated;

-- Public survey endpoint returns only the event title and date; submissions only update the
-- matching guest email and the two fixed answers on that event.
create or replace function public.get_guest_survey(p_token text) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('name', e.name, 'date', e.date)
  from public.events e
  where e.guest_survey_token = p_token and p_token is not null and length(p_token) >= 12;
$$;

create or replace function public.submit_guest_survey(
  p_token text,
  p_email text,
  p_rating int,
  p_meaningful_connection boolean
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  target_event_id uuid;
  normalized_email text := lower(btrim(p_email));
begin
  if p_token is null or length(p_token) < 12 then
    raise exception 'Survey link is invalid';
  end if;
  if normalized_email is null or length(normalized_email) > 254
     or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;
  if p_meaningful_connection is null then
    raise exception 'Select whether you made a meaningful connection';
  end if;

  select e.id into target_event_id from public.events e
  where e.guest_survey_token = p_token for update;
  if target_event_id is null then raise exception 'This survey link is no longer available'; end if;

  insert into public.event_guests (event_id, team_id, email, survey_rating, meaningful_connection, surveyed_at)
  select e.id, e.team_id, normalized_email, p_rating, p_meaningful_connection, now()
  from public.events e where e.id = target_event_id
  on conflict (event_id, email) do update set
    survey_rating = excluded.survey_rating,
    meaningful_connection = excluded.meaningful_connection,
    surveyed_at = now();
end;
$$;

revoke all on function public.get_guest_survey(text) from public;
revoke all on function public.submit_guest_survey(text, text, int, boolean) from public;
grant execute on function public.get_guest_survey(text) to anon, authenticated;
grant execute on function public.submit_guest_survey(text, text, int, boolean) to anon, authenticated;
