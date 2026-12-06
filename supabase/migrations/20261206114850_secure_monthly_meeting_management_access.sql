drop policy if exists "active employees can read monthly meeting content" on public.monthly_meeting_content;
drop policy if exists "management members can read monthly meeting content" on public.monthly_meeting_content;
create policy "management members can read monthly meeting content" on public.monthly_meeting_content
for select to authenticated
using (exists (
  select 1 from public.app_users u
  where u.user_id = (select auth.uid()) and u.is_active = true
    and (u.role in ('admin','editor') or u.can_view_management = true)
));

drop policy if exists "management viewers read sales lines" on public.sales_lines;
create policy "management viewers read sales lines" on public.sales_lines
for select to authenticated
using (exists (
  select 1 from public.app_users u
  where u.user_id = (select auth.uid()) and u.is_active = true
    and (u.role in ('admin','editor') or u.can_view_management = true)
));

drop policy if exists "management viewers read monthly batches" on public.weekly_batches;
create policy "management viewers read monthly batches" on public.weekly_batches
for select to authenticated
using (exists (
  select 1 from public.app_users u
  where u.user_id = (select auth.uid()) and u.is_active = true
    and (u.role in ('admin','editor') or u.can_view_management = true)
));
