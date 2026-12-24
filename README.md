# Kunal Weds Bhawana

An interactive wedding invitation built with React, TypeScript, Vite, PixiJS, GSAP, and Supabase.

## Run locally

```powershell
npm.cmd install
npm.cmd run dev
```

Open the local URL printed by Vite. Edit all wedding details in `src/config.ts`. The venue section remains hidden until `venue` is filled in. The invitation includes original gentle Indian wedding instrumental music in `public/assets/`. It tries to start at low volume when the site loads and can be paused with the music button. If a browser blocks audible autoplay, it starts on the guest's first interaction.

## Connect guest features

1. Create a Supabase project.
2. For a new database, run `supabase/schema.sql`, then `supabase/admin-dashboard.sql` in the SQL editor. If you used an earlier schema with `reactions`, run `supabase/migrate-one-like.sql` first, then `supabase/admin-dashboard.sql`. Re-running `admin-dashboard.sql` applies the latest permissions.
3. Copy `.env.example` to `.env.local` and fill in your project URL and **anon** key. Never use a service role key in the website.
4. Restart Vite.

Wishes and likes are shared through Supabase. Each browser has one active like and can remove it with another tap. A database unique index prevents duplicate active likes. Clearing browser storage or using another device can create another anonymous identity. Before connecting Supabase, wishes and likes are saved only in the local browser for preview.

## Admin dashboard

Open `/admin` on the same site. There is no login and no link from the invitation. The dashboard is read-only and includes live statistics, wishes with search/date/sort/pagination, CSV export, likes charts/history, and anonymous visitor analytics. Supabase broadcasts changes to the dashboard; a 15-second refresh covers missed events. The dashboard shows a clear setup message if the database is not configured or the migration has not been run.

Because `/admin` has no authentication, anyone who knows its URL can see the dashboard. Dashboard wishes come from a SELECT-only database view, and statistics come from a read-only database function. Anonymous roles have no direct update, delete, truncate, or reset permission on wishes, likes, or visitors. Guest submissions retain a column-limited INSERT grant on wishes, and guest heart actions use a narrowly scoped `set_like` function. The dashboard exposes only aggregate visitor statistics and like timestamps, never raw browser identifiers or RSVP details. RSVP was removed from the invitation earlier; its dashboard total reads the legacy `rsvps` table if one exists, otherwise it is zero. No new RSVP responses are collected.

With no authentication, the browser cannot prove whether a request came from `/admin` or the invitation. Anyone can still use the public guest wish and heart endpoints, including from a browser console. Strictly separating admin and guest callers would require authentication or a server-side trusted boundary.

## Build and deploy

```powershell
npm.cmd run build
npm.cmd run preview
```

Import this folder as a Vite project in Vercel. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel project environment variables. Build command: `npm run build`. Output directory: `dist`. Share the resulting HTTPS URL on WhatsApp.

The pearl curtain uses anchored Verlet particles, distance constraints, touch momentum, and PixiJS batched sprites. The palace backdrop and peacock are original generated artwork in `public/assets/`.
