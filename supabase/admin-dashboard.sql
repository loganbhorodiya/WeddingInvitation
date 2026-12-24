-- Run after schema.sql (or after migrate-one-like.sql on an existing project).
-- The dashboard has no authentication: its aggregate data and wishes are public.
-- Existing reactions are preserved as likes.
do $$ begin
  if to_regclass('public.reactions') is not null and to_regclass('public.likes') is null then
    alter table public.reactions rename to likes;
  end if;
end $$;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='likes' and column_name='visitor_id') then
    alter table public.likes rename column visitor_id to anonymous_id;
  end if;
end $$;
create table if not exists public.likes (
  id uuid primary key default gen_random_uuid(),
  invitation_id text not null,
  anonymous_id text not null,
  created_at timestamptz not null default now(),
  unique (invitation_id, anonymous_id)
);
create unique index if not exists likes_one_per_browser on public.likes(invitation_id, anonymous_id);
create index if not exists likes_invitation_date on public.likes(invitation_id, created_at desc);
create table if not exists public.visitors (
  id uuid primary key default gen_random_uuid(),
  invitation_id text not null,
  anonymous_id text not null,
  visited_at timestamptz not null default now(),
  curtain_interacted boolean not null default false,
  invitation_opened boolean not null default false
);
create index if not exists visitors_invitation_date on public.visitors(invitation_id, visited_at desc);
alter table public.likes enable row level security;
alter table public.visitors enable row level security;
alter table public.wishes enable row level security;
revoke all on public.wishes from public, anon, authenticated;
revoke all on public.likes from public, anon, authenticated;
revoke all on public.visitors from public, anon, authenticated;
do $$ begin
  if to_regclass('public.reactions') is not null then
    revoke all on public.reactions from public, anon, authenticated;
  end if;
end $$;
grant select on public.wishes to anon;
grant insert (invitation_id, guest_name, message) on public.wishes to anon;
grant insert (id, invitation_id, anonymous_id) on public.visitors to anon;
do $$ begin
  if to_regclass('public.rsvps') is not null then
    revoke all on public.rsvps from public, anon, authenticated;
  end if;
end $$;
drop policy if exists "Guests count reactions" on public.likes;
drop policy if exists "Guests add reactions" on public.likes;
drop policy if exists "Record anonymous visit" on public.visitors;
create policy "Record anonymous visit" on public.visitors for insert to anon with check (true);

-- The dashboard reads this view. It has no write grant or write rules.
create or replace view public.dashboard_wishes with (security_invoker = true) as
select id, invitation_id, guest_name, message, created_at from public.wishes;
revoke all on public.dashboard_wishes from public, anon, authenticated;
grant select on public.dashboard_wishes to anon;

create or replace function public.has_liked(p_invitation_id text, p_anonymous_id text)
returns boolean language sql security definer set search_path = '' as $$
  select exists(select 1 from public.likes where invitation_id=p_invitation_id and anonymous_id=p_anonymous_id);
$$;
create or replace function public.set_like(p_invitation_id text, p_anonymous_id text, p_active boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_anonymous_id !~ '^[0-9a-fA-F-]{36}$' or length(p_invitation_id)>100 then raise exception 'Invalid request'; end if;
  if p_active then
    insert into public.likes(invitation_id, anonymous_id) values (p_invitation_id, p_anonymous_id)
    on conflict (invitation_id, anonymous_id) do nothing;
  else
    delete from public.likes where invitation_id=p_invitation_id and anonymous_id=p_anonymous_id;
  end if;
  return p_active;
end $$;
create or replace function public.mark_visitor_event(p_visit_id uuid, p_anonymous_id text, p_event text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_event='curtain' then
    update public.visitors set curtain_interacted=true where id=p_visit_id and anonymous_id=p_anonymous_id;
  elsif p_event='opened' then
    update public.visitors set invitation_opened=true where id=p_visit_id and anonymous_id=p_anonymous_id;
  end if;
end $$;
revoke all on function public.has_liked(text,text) from public, anon, authenticated;
revoke all on function public.set_like(text,text,boolean) from public, anon, authenticated;
revoke all on function public.mark_visitor_event(uuid,text,text) from public, anon, authenticated;
grant execute on function public.has_liked(text,text) to anon;
grant execute on function public.set_like(text,text,boolean) to anon;
grant execute on function public.mark_visitor_event(uuid,text,text) to anon;

create or replace function public.dashboard_snapshot(p_invitation_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; rsvp_total bigint := 0;
begin
  if to_regclass('public.rsvps') is not null then
    execute 'select count(*) from public.rsvps where invitation_id=$1' into rsvp_total using p_invitation_id;
  end if;
  select jsonb_build_object(
    'totalLikes', (select count(*) from public.likes where invitation_id=p_invitation_id),
    'totalWishes', (select count(*) from public.wishes where invitation_id=p_invitation_id),
    'totalVisits', (select count(*) from public.visitors where invitation_id=p_invitation_id),
    'uniqueVisitors', (select count(distinct anonymous_id) from public.visitors where invitation_id=p_invitation_id),
    'opened', (select count(*) from public.visitors where invitation_id=p_invitation_id and invitation_opened),
    'curtain', (select count(distinct anonymous_id) from public.visitors where invitation_id=p_invitation_id and curtain_interacted),
    'todayWishes', (select count(*) from public.wishes where invitation_id=p_invitation_id and (created_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date),
    'todayLikes', (select count(*) from public.likes where invitation_id=p_invitation_id and (created_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date),
    'yesterdayLikes', (select count(*) from public.likes where invitation_id=p_invitation_id and (created_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date-1),
    'last7Likes', (select count(*) from public.likes where invitation_id=p_invitation_id and (created_at at time zone 'Asia/Kolkata')::date >= (now() at time zone 'Asia/Kolkata')::date-6),
    'rsvpResponses', rsvp_total,
    'dailyLikes', (select coalesce(jsonb_agg(jsonb_build_object('day',d::date::text,'count',(select count(*) from public.likes l where l.invitation_id=p_invitation_id and (l.created_at at time zone 'Asia/Kolkata')::date=d::date)) order by d),'[]'::jsonb) from generate_series((now() at time zone 'Asia/Kolkata')::date-13,(now() at time zone 'Asia/Kolkata')::date,'1 day'::interval) d),
    'dailyVisits', (select coalesce(jsonb_agg(jsonb_build_object('day',d::date::text,'count',(select count(*) from public.visitors v where v.invitation_id=p_invitation_id and (v.visited_at at time zone 'Asia/Kolkata')::date=d::date)) order by d),'[]'::jsonb) from generate_series((now() at time zone 'Asia/Kolkata')::date-13,(now() at time zone 'Asia/Kolkata')::date,'1 day'::interval) d),
    'likeHistory', (select coalesce(jsonb_agg(created_at order by created_at desc),'[]'::jsonb) from (select created_at from public.likes where invitation_id=p_invitation_id order by created_at desc limit 100) recent)
  ) into result;
  return result;
end $$;
revoke all on function public.dashboard_snapshot(text) from public, anon, authenticated;
grant execute on function public.dashboard_snapshot(text) to anon;

create or replace function public.dashboard_notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('table',TG_TABLE_NAME), 'changed', 'wedding-dashboard:' || coalesce(new.invitation_id,old.invitation_id), false);
  return coalesce(new,old);
end $$;
revoke all on function public.dashboard_notify() from public, anon, authenticated;
drop trigger if exists wishes_dashboard_notify on public.wishes;
create trigger wishes_dashboard_notify after insert or delete on public.wishes for each row execute function public.dashboard_notify();
drop trigger if exists likes_dashboard_notify on public.likes;
create trigger likes_dashboard_notify after insert or delete on public.likes for each row execute function public.dashboard_notify();
drop trigger if exists visitors_dashboard_notify on public.visitors;
create trigger visitors_dashboard_notify after insert or update on public.visitors for each row execute function public.dashboard_notify();
