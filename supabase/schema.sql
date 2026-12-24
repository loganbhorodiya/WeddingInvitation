-- Run in the Supabase SQL editor. Use only the public anon key in Vite.
create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  invitation_id text not null,
  guest_name text not null check (char_length(guest_name) between 1 and 80),
  message text not null check (char_length(message) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists wishes_invitation_date on public.wishes(invitation_id, created_at desc);
alter table public.wishes enable row level security;
grant select on public.wishes to anon;
grant insert (invitation_id, guest_name, message) on public.wishes to anon;
create policy "Guests read wishes" on public.wishes for select to anon using (true);
create policy "Guests submit wishes" on public.wishes for insert to anon with check (true);
