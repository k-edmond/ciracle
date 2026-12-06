create table if not exists public.weekly_meetings (
  week_start date primary key,
  week_end date not null,
  content jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table public.weekly_meetings enable row level security;
grant select, insert, update on public.weekly_meetings to authenticated;

drop policy if exists "active employees can read weekly meetings" on public.weekly_meetings;
create policy "active employees can read weekly meetings"
on public.weekly_meetings for select to authenticated
using (exists (
  select 1 from public.app_users u
  where u.user_id = (select auth.uid()) and u.is_active = true
));

drop policy if exists "managers can create weekly meetings" on public.weekly_meetings;
create policy "managers can create weekly meetings"
on public.weekly_meetings for insert to authenticated
with check (exists (
  select 1 from public.app_users u
  where u.user_id = (select auth.uid()) and u.is_active = true and u.role in ('admin','editor')
));

drop policy if exists "managers can update weekly meetings" on public.weekly_meetings;
create policy "managers can update weekly meetings"
on public.weekly_meetings for update to authenticated
using (exists (
  select 1 from public.app_users u
  where u.user_id = (select auth.uid()) and u.is_active = true and u.role in ('admin','editor')
))
with check (exists (
  select 1 from public.app_users u
  where u.user_id = (select auth.uid()) and u.is_active = true and u.role in ('admin','editor')
));

create or replace function public.get_weekly_meeting_sales_data()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare v_uid uuid := auth.uid(); v_result jsonb;
begin
  if v_uid is null or not exists (
    select 1 from public.app_users u
    where u.user_id = v_uid and u.is_active = true
  ) then
    raise exception 'not authorized to view weekly meeting sales';
  end if;

  with finance_files as (
    select sf.id, sf.uploaded_at,
      case when jsonb_typeof(sf.metadata->'detected_months')='array'
        then array(select left(value,7) from jsonb_array_elements_text(sf.metadata->'detected_months'))
        else array[coalesce(sf.metadata->>'period_month',left(sf.reporting_period_start::text,7))]
      end months
    from public.source_files sf
    where sf.status='processed'
      and sf.metadata->>'source_kind'='finance'
      and sf.metadata->>'finance_document_type'='sales_detail'
  ),
  month_candidates as (
    select f.id, f.uploaded_at, m.month
    from finance_files f
    cross join lateral unnest(f.months) m(month)
    where m.month is not null and m.month<>''
  ),
  latest_by_month as (
    select distinct on(month) month, id as file_id
    from month_candidates
    order by month, uploaded_at desc
  ),
  sales_rows as (
    select
      left(coalesce(r.raw_payload->>'商品销售明细表',r.raw_payload->>'销售日期',''),10) sale_date,
      upper(trim(coalesce(r.raw_payload->>'__EMPTY_4',r.raw_payload->>'商品编号',''))) code,
      coalesce(r.raw_payload->>'__EMPTY_5',r.raw_payload->>'商品名称','') name,
      coalesce(r.raw_payload->>'__EMPTY_6',r.raw_payload->>'规格型号','') spec,
      coalesce(r.raw_payload->>'__EMPTY_3',r.raw_payload->>'客户名称','') customer,
      coalesce(r.raw_payload->>'__EMPTY_2',r.raw_payload->>'客户编码','') customer_code,
      coalesce(r.raw_payload->>'__EMPTY_1',r.raw_payload->>'客户类别','未分类') channel,
      coalesce(nullif(regexp_replace(coalesce(r.raw_payload->>'__EMPTY_9',r.raw_payload->>'数量','0'),'[^0-9.-]','','g'),''),'0')::numeric qty,
      coalesce(nullif(regexp_replace(coalesce(r.raw_payload->>'__EMPTY_12',r.raw_payload->>'销售收入','0'),'[^0-9.-]','','g'),''),'0')::numeric amount
    from public.raw_records r
    join public.import_batches b on b.id=r.batch_id
    join public.source_files sf on sf.id=b.source_file_id
    join latest_by_month lm on lm.file_id=sf.id
      and lm.month=left(coalesce(r.raw_payload->>'商品销售明细表',r.raw_payload->>'销售日期',''),7)
    where r.record_type='sales_detail'
      and sf.status='processed'
      and left(coalesce(r.raw_payload->>'商品销售明细表',r.raw_payload->>'销售日期',''),10) similar to '____-__-__'
      and nullif(trim(coalesce(r.raw_payload->>'__EMPTY_4',r.raw_payload->>'商品编号','')),'') is not null
      and upper(trim(coalesce(r.raw_payload->>'__EMPTY_4',r.raw_payload->>'商品编号',''))) <> '952765037457'
      and nullif(trim(coalesce(r.raw_payload->>'__EMPTY_3',r.raw_payload->>'客户名称','')),'') is not null
  )
  select jsonb_build_object('sales',coalesce((select jsonb_agg(to_jsonb(s)) from sales_rows s),'[]'::jsonb))
  into v_result;
  return v_result;
end;
$function$;

revoke all on function public.get_weekly_meeting_sales_data() from public;
grant execute on function public.get_weekly_meeting_sales_data() to authenticated;
