-- ConnectAssist v9 migration (attendance sign-ups and contact category removal).
-- Paste into Supabase -> SQL Editor and click Run. Safe to run more than once.

alter table public.events
  add column if not exists signup_count int;

drop policy if exists "team members remove unused contact categories" on public.contact_categories;
create policy "team members remove unused contact categories" on public.contact_categories for delete to authenticated
  using (
    team_id = (select public.current_team_id())
    and not exists (
      select 1 from public.contacts
      where contacts.team_id = contact_categories.team_id
        and lower(contacts.category) = lower(contact_categories.name)
    )
  );

notify pgrst, 'reload schema';
