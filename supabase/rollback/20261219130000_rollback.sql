-- Rollback 20261219130000_crm_quality_cache: crm_quality_report ძველი სახით (20261219090000), ქეშის მოხსნა.
select cron.unschedule(jobid) from cron.job where jobname = 'crm-quality-cache';

create or replace function public.crm_quality_report(
  p_project text default null,
  p_manager int default null,
  p_year int default null,
  p_month int default null,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_out jsonb;
begin
  if not ((select public.has_module('itcrm')) and (select public.has_report('crm_data_quality'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  if not (select public.sees_all_projects()) then
    raise exception 'ეს რეპორტი მთელ ბაზას აჩვენებს და ყველა პროექტზე წვდომას საჭიროებს' using errcode = '42501';
  end if;
  if p_month is not null and (p_month < 1 or p_month > 12) then
    raise exception 'არასწორი თვე' using errcode = '22023';
  end if;

  with
  deals_f as (
    select q.* from public.crm_quality_deals q
    where (p_project is null or q.project = p_project)
      and (p_manager is null or q.assigned = p_manager)
      and (p_year is null or extract(year from q.d) = p_year)
      and (p_month is null or extract(month from q.d) = p_month)
      and (p_from is null or q.d >= p_from)
      and (p_to is null or q.d <= p_to)
  ),
  cproj as (
    select q.contact_id,
           array_agg(distinct q.project) filter (where q.project is not null and q.project <> 'NONE') as projs,
           bool_or(q.category_id = 3) as asc_client
    from public.crm_quality_deals q
    where q.contact_id is not null
    group by q.contact_id
  ),
  contacts_f as (
    select c.id, c.d, c.filled, coalesce(cp.asc_client, false) as asc_client
    from public.crm_quality_contacts c
    left join cproj cp on cp.contact_id = c.id
    where (p_project is null
           or (p_project = 'NONE' and coalesce(cardinality(cp.projs), 0) = 0)
           or p_project = any(coalesce(cp.projs, '{}')))
      and (p_manager is null or c.assigned = p_manager)
      and (p_year is null or extract(year from c.d) = p_year)
      and (p_month is null or extract(month from c.d) = p_month)
      and (p_from is null or c.d >= p_from)
      and (p_to is null or c.d <= p_to)
  ),
  members as (
    select c.id, c.asc_client, dd.group_id, dd.how
    from contacts_f c join public.crm_quality_dups dd on dd.contact_id = c.id and dd.group_id is not null
  ),
  grp as (
    select m.group_id, count(*) as n, bit_or(m.how) as h from members m group by m.group_id
  )
  select jsonb_build_object(
    'status', (select s.value - 'cursor' || jsonb_build_object('running', s.value->'cursor' is not null and s.value->'cursor' <> 'null'::jsonb,
                                                               'stage', s.value->'cursor'->>'stage')
               from public.sync_state s where s.key = 'crm_quality'),
    'fields', coalesce((select jsonb_agg(jsonb_build_array(f.entity, f.ord, f.code, f.label, f.type, f.custom) order by f.entity desc, f.ord)
                        from public.crm_quality_fields f where f.active), '[]'::jsonb),
    'sections', coalesce((select jsonb_agg(jsonb_build_array(s.layout, s.so, s.section, s.fo, s.code) order by s.layout, s.so, s.fo)
                          from public.crm_quality_sections s), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_array(u.id, u.name, coalesce(u.active, true)) order by u.name)
                       from public.bx_users u
                       where exists (select 1 from public.crm_quality_deals q where q.assigned = u.id)
                          or exists (select 1 from public.crm_quality_contacts c where c.assigned = u.id)), '[]'::jsonb),
    'totals', jsonb_build_object(
      'deals', (select count(*) from deals_f),
      'sales', (select count(*) from deals_f where category_id = 0),
      'after', (select count(*) from deals_f where category_id = 3),
      'contacts', (select count(*) from contacts_f)
    ),
    'deal_fill', coalesce((select jsonb_agg(jsonb_build_array(x.f, x.s, x.a, x.n) order by x.f) from (
        select f, count(*) filter (where q.category_id = 0) as s, count(*) filter (where q.category_id = 3) as a, count(*) as n
        from deals_f q, unnest(q.filled) f group by f) x), '[]'::jsonb),
    'contact_fill', coalesce((select jsonb_agg(jsonb_build_array(x.f, x.n) order by x.f) from (
        select f, count(*) as n from contacts_f c, unnest(c.filled) f group by f) x), '[]'::jsonb),
    'dup', jsonb_build_object(
      'contacts', (select count(*) from contacts_f),
      'dup_records', (select count(*) from members),
      'dup_groups', (select count(*) from grp),
      'asc', (select count(*) from contacts_f where asc_client),
      'asc_dup', (select count(*) from members where asc_client),
      'suspects', (select count(*) from contacts_f c join public.crm_quality_dups dd on dd.contact_id = c.id and dd.suspect),
      'by_pn', (select count(*) from grp where h & 1 > 0),
      'by_phone', (select count(*) from grp where h & 2 > 0),
      'by_email', (select count(*) from grp where h & 4 > 0),
      'size1', (select count(*) from grp where n = 1),
      'size2', (select count(*) from grp where n = 2),
      'size3', (select count(*) from grp where n = 3),
      'size4', (select count(*) from grp where n = 4),
      'size5', (select count(*) from grp where n >= 5)
    ),
    'trend', coalesce((select jsonb_agg(jsonb_build_array(x.m, x.n, x.dups) order by x.m) from (
        select to_char(c.d, 'YYYY-MM') as m, count(*) as n,
               count(*) filter (where dd.group_id is not null and dd.group_id <> c.id) as dups
        from contacts_f c left join public.crm_quality_dups dd on dd.contact_id = c.id
        where c.d is not null
        group by 1) x), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.crm_quality_report(text, int, int, int, date, date) from public, anon;
grant execute on function public.crm_quality_report(text, int, int, int, date, date) to authenticated, service_role;

drop function if exists public.crm_quality_cache_refresh();
drop function if exists public.crm_quality_report_core(text, int, int, int, date, date);
drop table if exists public.crm_quality_cache;
delete from supabase_migrations.schema_migrations where version = '20261219130000';
