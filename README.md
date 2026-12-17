# ConnectAssist

ConnectAssist is an event-planning workspace for the Connector team at The Social Hub The Hague. It brings event details, schedules, room layouts, and contact information together so the team can plan events and share a clear rundown with staff.

## What it does

- Create and manage events, including recurring events.
- Generate and edit event rundowns, with a dashboard for upcoming work and to-dos.
- Browse past events and search event and contact information.
- Track post-event attendance, ratings, and reflections.
- Keep an event guest list, import Eventbrite spreadsheets, and collect feedback through a per-event QR survey.
- Build room layouts with draggable furniture, previous-event floor-plan reuse, undo/redo, and live table and seat counts.
- Export a rundown or floor plan as a PDF, or share a read-only rundown link with staff.
- Maintain a vendor and contact directory.

The floor-plan builder includes Restaurant & Bar, Meeting Space 1, Meeting Space 2+3, Catwalk, and Lobby. Room dimensions are estimates; update them in `src/lib/rooms.ts` when verified measurements are available.

## Tech stack

- React 18, TypeScript, and Vite
- Supabase for hosted data and authentication
- Browser storage for local demo data
- jsPDF for client-side PDF export
- Netlify for deployment

## Run locally

Requirements: Node.js and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. With the Supabase variables unset, ConnectAssist runs in demo mode and stores data in the current browser. Use **Load sample events** on the dashboard to explore the app. Demo data is not synced or backed up.

To use a Supabase project, copy `.env.example` to `.env` and set:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Restart the dev server after changing environment variables. Do not put a Supabase service-role key in the browser app.

## Supabase setup

1. Create a Supabase project.
2. Open the project's **SQL Editor**, run the contents of [`supabase/schema.sql`](./supabase/schema.sql), and confirm the tables and policies were created.
3. In Supabase Authentication, disable public sign-ups and create accounts for the authorized team members.
4. Assign each approved account to a pre-created Team in Supabase SQL Editor. The schema creates **The Hague** and **Amsterdam**. Accounts are not assigned automatically; an account without a Team remains blocked. Assign accounts individually or list only the approved emails:

   ```sql
   insert into team_members (user_id, team_id)
   select id, (select id from teams where name = 'The Hague')
   from auth.users where email in ('existing1@example.com', 'existing2@example.com')
   on conflict (user_id) do update set team_id = excluded.team_id;
   ```

   Change the Team name and email list as needed. Do not include an account until you have decided which Team it belongs to.
5. Add the project URL and anon key to `.env` locally and to the deployment environment.

For an existing project, run [`supabase/migration_v6.sql`](./supabase/migration_v6.sql). It creates the two Teams, assigns existing records to The Hague, and enforces Team-scoped access. It intentionally does not assign accounts automatically: run the account-mapping SQL above only for accounts you approve. It also ensures account-specific palette preferences exist.

For team-shared custom contact categories on an existing project, run [`supabase/migration_v7.sql`](./supabase/migration_v7.sql) after v6. Team members can add categories; they are stored per Team and available to teammates in the Contacts filters and contact form.

For contact website links on an existing project, run [`supabase/migration_v8.sql`](./supabase/migration_v8.sql) after v7.

For sign-up tracking and removal of unused custom contact categories on an existing project, run [`supabase/migration_v9.sql`](./supabase/migration_v9.sql) after v8. Categories can only be removed after contacts using them have been reassigned.

For event guest lists and QR feedback surveys on an existing project, run [`supabase/migration_v10.sql`](./supabase/migration_v10.sql) after v9. The public survey link reveals only the event name and date and accepts the fixed rating and meaningful-connection questions.

The schema can be re-run to apply its table, column, index, policy, and function definitions. Row-level security restricts event, guest, contact, and floor-plan data to the signed-in user's Team. Palette preferences are private to each account. Public links are explicit exceptions: rundown links reveal only their selected rundown and limited contact names/categories, while guest survey links reveal only the event name and date.

## Build and preview

```bash
npm run build
npm run preview
```

`npm run build` runs the TypeScript project build and creates the production site in `dist/`.

## Deploy

The repository is configured for Netlify in [`netlify.toml`](./netlify.toml). Import the repository in Netlify and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the site's environment variables. Netlify builds with `npm run build` and publishes `dist/`; the redirect configuration supports client-side routes.

## Project layout

```text
src/
  components/  Shared interface components
  data/        Supabase and browser-storage data layers, sample data
  lib/         Scheduling, recurrence, floor plans, PDF, dates, and helpers
  pages/       Application screens
  state/       Authentication, app data, and notifications
supabase/
  schema.sql   Tables, row-level security, and public share-link function
```

Useful configuration lives in:

- `src/config.ts` — rooms, week start, and rundown owner suggestions
- `src/lib/rooms.ts` — room dimensions and fixed layout features
- `src/lib/schedule.ts` — default rundown timings

## Privacy

- Contact records contain only the details needed to coordinate events.
- Deleting a contact removes its references from events.
- Shared rundowns show vendor names and categories, not contact details.
- Guest names, email addresses, and optional survey responses are stored per event. Survey responses are matched to guest records by email address; a survey can also add a guest when that email was not imported.
- The public feedback survey requires the guest's email and records only a 1–5 event rating and whether they made a meaningful connection. Public survey links reveal only the event name and date.
