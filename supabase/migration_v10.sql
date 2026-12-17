-- ConnectAssist v10 migration (event guest lists and public feedback surveys).
-- Paste into Supabase -> SQL Editor and click Run. Safe to run more than once.

alter table public.events
  add column if not exists guest_survey_token text;

create unique index if not exists events_guest_survey_token_idx
  on public.events (guest_survey_token) where guest_survey_token is not null;

create table if not exists public.event_guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  team_id uuid not null default public.current_team_id() references public.teams(id) on delete cascade,
  name text not null default '',
  email text not null,
  survey_rating int check (survey_rating between 1 and 5),
  meaningful_connection boolean,
  registered_at timestamptz not null default now(),
  surveyed_at timestamptz,
  unique (event_id, email)
);

create index if not exists event_guests_team_idx on public.event_guests (team_id);
create index if not exists event_guests_event_idx on public.event_guests (event_id);

alter table public.event_guests enable row level security;
drop policy if exists "team members access" on public.event_guests;
create policy "team members access" on public.event_guests for all to authenticated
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

  select e.id into target_event_id
  from public.events e
  where e.guest_survey_token = p_token
  for update;
  if target_event_id is null then
    raise exception 'This survey link is no longer available';
  end if;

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

notify pgrst, 'reload schema';
