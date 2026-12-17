-- ConnectAssist v11 migration (expanded guest feedback survey).
-- Paste into Supabase -> SQL Editor and click Run. Safe to run more than once.

alter table public.event_guests
  add column if not exists would_come_again boolean,
  add column if not exists welcome_rating int check (welcome_rating between 1 and 5),
  add column if not exists first_tsh_event boolean,
  add column if not exists consent_to_store boolean not null default false;

drop function if exists public.submit_guest_survey(text, text, int, boolean);

create or replace function public.submit_guest_survey(
  p_token text,
  p_email text,
  p_full_name text,
  p_rating int,
  p_meaningful_connection boolean,
  p_would_come_again boolean,
  p_welcome_rating int,
  p_first_tsh_event boolean,
  p_consent_to_store boolean
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  target_event_id uuid;
  normalized_email text := lower(btrim(p_email));
  normalized_name text := btrim(p_full_name);
begin
  if p_token is null or length(p_token) < 12 then
    raise exception 'Survey link is invalid';
  end if;
  if normalized_email is null or length(normalized_email) > 254
     or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if normalized_name is null or length(normalized_name) = 0 or length(normalized_name) > 120 then
    raise exception 'Enter your full name';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;
  if p_meaningful_connection is null then
    raise exception 'Select whether you made a meaningful connection';
  end if;
  if p_would_come_again is null then
    raise exception 'Select whether you would come again';
  end if;
  if p_welcome_rating is null or p_welcome_rating < 1 or p_welcome_rating > 5 then
    raise exception 'Welcome score must be between 1 and 5';
  end if;
  if p_first_tsh_event is null then
    raise exception 'Select whether this is your first TSH event';
  end if;
  if p_consent_to_store is distinct from true then
    raise exception 'Consent is required';
  end if;

  select e.id into target_event_id
  from public.events e
  where e.guest_survey_token = p_token
  for update;
  if target_event_id is null then
    raise exception 'This survey link is no longer available';
  end if;

  insert into public.event_guests (
    event_id, team_id, name, email, survey_rating, meaningful_connection,
    would_come_again, welcome_rating, first_tsh_event, consent_to_store, surveyed_at
  )
  select e.id, e.team_id, normalized_name, normalized_email, p_rating, p_meaningful_connection,
         p_would_come_again, p_welcome_rating, p_first_tsh_event, true, now()
  from public.events e where e.id = target_event_id
  on conflict (event_id, email) do update set
    name = excluded.name,
    survey_rating = excluded.survey_rating,
    meaningful_connection = excluded.meaningful_connection,
    would_come_again = excluded.would_come_again,
    welcome_rating = excluded.welcome_rating,
    first_tsh_event = excluded.first_tsh_event,
    consent_to_store = excluded.consent_to_store,
    surveyed_at = now();
end;
$$;

revoke all on function public.submit_guest_survey(text, text, text, int, boolean, boolean, int, boolean, boolean) from public;
grant execute on function public.submit_guest_survey(text, text, text, int, boolean, boolean, int, boolean, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
