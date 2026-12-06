create table if not exists public.monthly_meeting_content (
  month_start date primary key,
  content jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.monthly_meeting_content enable row level security;
grant select, insert, update on public.monthly_meeting_content to authenticated;
drop policy if exists "active employees can read monthly meeting content" on public.monthly_meeting_content;
create policy "active employees can read monthly meeting content"
on public.monthly_meeting_content for select to authenticated
using (exists (select 1 from public.app_users u where u.user_id=(select auth.uid()) and u.is_active=true));
drop policy if exists "managers can insert monthly meeting content" on public.monthly_meeting_content;
create policy "managers can insert monthly meeting content"
on public.monthly_meeting_content for insert to authenticated
with check (exists (select 1 from public.app_users u where u.user_id=(select auth.uid()) and u.is_active=true and u.role in ('admin','editor')));
drop policy if exists "managers can update monthly meeting content" on public.monthly_meeting_content;
create policy "managers can update monthly meeting content"
on public.monthly_meeting_content for update to authenticated
using (exists (select 1 from public.app_users u where u.user_id=(select auth.uid()) and u.is_active=true and u.role in ('admin','editor')))
with check (exists (select 1 from public.app_users u where u.user_id=(select auth.uid()) and u.is_active=true and u.role in ('admin','editor')));

create table if not exists public.weekly_meeting_events (
  id uuid primary key default gen_random_uuid(),
  event_date date not null,
  title text not null,
  note text not null default '',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists weekly_meeting_events_event_date_idx on public.weekly_meeting_events(event_date);
alter table public.weekly_meeting_events enable row level security;
grant select, insert, delete on public.weekly_meeting_events to authenticated;
drop policy if exists "active employees can read weekly meeting events" on public.weekly_meeting_events;
create policy "active employees can read weekly meeting events"
on public.weekly_meeting_events for select to authenticated
using (exists (select 1 from public.app_users u where u.user_id=(select auth.uid()) and u.is_active=true));
drop policy if exists "managers can add weekly meeting events" on public.weekly_meeting_events;
create policy "managers can add weekly meeting events"
on public.weekly_meeting_events for insert to authenticated
with check (exists (select 1 from public.app_users u where u.user_id=(select auth.uid()) and u.is_active=true and u.role in ('admin','editor')));
drop policy if exists "managers can delete weekly meeting events" on public.weekly_meeting_events;
create policy "managers can delete weekly meeting events"
on public.weekly_meeting_events for delete to authenticated
using (exists (select 1 from public.app_users u where u.user_id=(select auth.uid()) and u.is_active=true and u.role in ('admin','editor')));
