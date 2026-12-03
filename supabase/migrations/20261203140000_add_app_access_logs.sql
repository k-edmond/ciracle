create table if not exists public.app_access_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  event_type text not null check (event_type in ('login','visit','logout')),
  route text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists app_access_logs_created_at_idx
  on public.app_access_logs (created_at desc);
create index if not exists app_access_logs_user_created_idx
  on public.app_access_logs (user_id, created_at desc);

alter table public.app_access_logs enable row level security;
grant select, insert on public.app_access_logs to authenticated;

drop policy if exists "members log own access events" on public.app_access_logs;
create policy "members log own access events"
  on public.app_access_logs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and event_type in ('login', 'visit', 'logout')
  );

drop policy if exists "admins read access logs" on public.app_access_logs;
create policy "admins read access logs"
  on public.app_access_logs for select to authenticated
  using (
    exists (
      select 1
      from public.app_users u
      where u.user_id = (select auth.uid())
        and u.is_active = true
        and u.role = 'admin'
    )
  );
