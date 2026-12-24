-- Run this once if the earlier schema.sql was already applied.
-- Existing reactions receive distinct IDs so their counts are preserved.
alter table public.reactions add column if not exists visitor_id text;
update public.reactions set visitor_id = id::text where visitor_id is null;
alter table public.reactions alter column visitor_id set not null;
create unique index if not exists reactions_one_per_visitor on public.reactions(invitation_id, visitor_id);
