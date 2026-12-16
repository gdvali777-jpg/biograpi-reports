-- Cold Leads report ("Cold Leads", Sales module) — requested by GD 16.12.2026.
-- Every pipeline-0 deal created on or after 2023-01-01 (Tbilisi time), with ten columns:
--   deal, contact, project, Junk status comment, Comment for sales managers, comment (COMMENTS),
--   contact work phone, contact work e-mail, stage, junk stage.
--
-- Additive only: one new table (bx_contacts), one config row, two new functions. No existing table,
-- column, function, policy or profile row is changed, so every existing report stays as it is.
--
-- Access: has_module('sales') AND has_report('cold_leads'), plus the usual project scope.
--   The key is NOT added to anybody here: super admin / admin pass has_report as before, and an
--   admin turns it on per user in Users.
-- PII: contact name, work phone and work e-mail leave the function only when can_view_pii();
--   everybody else gets JSON null, and search by name / phone / e-mail is off for them.
-- Rollback: supabase/rollback/20261216090000_rollback.sql

-- 1) contacts (work phone / work e-mail). Written only by bitrix-sync (service role). No policy for
--    authenticated: the only read path is cold_leads_report() (SECURITY DEFINER).
create table if not exists public.bx_contacts (
  id          bigint primary key,
  name        text,
  work_phone  text,
  work_email  text,
  synced_at   timestamptz not null default now()
);
alter table public.bx_contacts enable row level security;
revoke all on table public.bx_contacts from anon, authenticated;

-- 2) which Bitrix fields feed the three UF columns (config, no redeploy). Codes from live bx_fields 16.12.2026:
--    UF_CRM_1684830733862 "Junk status comment" (string), UF_CRM_1684830791884 "Comment for sales managers"
--    (string), UF_CRM_1688542560212 "დაჯანქვის ეტაპი" (enumeration, label from bx_fields.items).
insert into public.app_settings (key, value)
values ('cold_leads', jsonb_build_object(
  'since', '2023-01-01',
  'fields', jsonb_build_object(
    'junk_comment', 'UF_CRM_1684830733862',
    'manager_comment', 'UF_CRM_1684830791884',
    'junk_stage', 'UF_CRM_1688542560212'
  )
))
on conflict (key) do nothing;

-- 3) UF value -> display text. Strings / numbers as they are; enumeration ids -> label from
--    bx_fields.items; multiple values joined with ", ".
create or replace function public.bx_uf_text(p_raw jsonb, p_code text)
returns text
language sql
stable
set search_path = public
as $fn$
  with v as (
    select case
             when p_code is null or p_raw is null or not (p_raw ? p_code) then null
             when jsonb_typeof(p_raw -> p_code) = 'array' then p_raw -> p_code
             else jsonb_build_array(p_raw -> p_code)
           end as arr
  ),
  items as (
    select f.items from public.bx_fields f where f.code = p_code and jsonb_typeof(f.items) = 'array'
  ),
  vals as (
    select coalesce(
             (select it ->> 'VALUE' from items, jsonb_array_elements(items.items) it where it ->> 'ID' = (e #>> '{}') limit 1),
             nullif(btrim(e #>> '{}'), '')
           ) as t,
           ord
    from v, jsonb_array_elements(v.arr) with ordinality as x(e, ord)
    where jsonb_typeof(e) <> 'null'
  )
  select nullif(string_agg(regexp_replace(t, '\[/?[a-z]+[^\]]*\]', '', 'gi'), ', ' order by ord), '')
  from vals
  where t is not null;
$fn$;
revoke all on function public.bx_uf_text(jsonb, text) from public, anon, authenticated;
grant execute on function public.bx_uf_text(jsonb, text) to service_role;

-- 4) the report RPC. Paged on the server (the whole base is tens of thousands of deals).
--    p_project: exact project_raw; p_stage: stage_id; p_q: deal id / title, and for PII users also
--    contact name, phone, e-mail. Order: newest deal first.
create or replace function public.cold_leads_report(
  p_limit   integer default 100,
  p_offset  integer default 0,
  p_project text    default null,
  p_stage   text    default null,
  p_q       text    default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_pii boolean;
  v_all boolean;
  v_since date;
  v_from timestamptz;
  v_jc text;
  v_mc text;
  v_js text;
  v_q text;
  v_limit integer;
  v_out jsonb;
begin
  if not ((select public.has_module('sales')) and (select public.has_report('cold_leads'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  v_pii := (select public.can_view_pii());
  v_all := (select public.sees_all_projects());
  v_limit := least(greatest(coalesce(p_limit, 100), 1), 1000);

  select coalesce((a.value ->> 'since')::date, date '2023-01-01'),
         nullif(a.value #>> '{fields,junk_comment}', ''),
         nullif(a.value #>> '{fields,manager_comment}', ''),
         nullif(a.value #>> '{fields,junk_stage}', '')
    into v_since, v_jc, v_mc, v_js
  from public.app_settings a where a.key = 'cold_leads';
  v_since := coalesce(v_since, date '2023-01-01');
  v_from := (v_since::timestamp at time zone 'Asia/Tbilisi');
  v_q := nullif(btrim(coalesce(p_q, '')), '');

  with
  base as materialized (
    select d.id, d.title, d.contact_id, d.stage_id, d.project_raw, d.comments, d.date_create, d.raw,
           d.contact_name, c.name as c_name, c.work_phone, c.work_email
    from public.deals d
    left join public.bx_contacts c on c.id = d.contact_id
    where d.category_id = 0
      and d.date_create >= v_from
      and (v_all or public.project_allowed(d.project_raw))
  ),
  scoped as materialized (
    select b.*
    from base b
    where (p_project is null or p_project = '' or b.project_raw is not distinct from p_project)
      and (p_stage is null or p_stage = '' or b.stage_id = p_stage)
      and (
        v_q is null
        or b.id::text = v_q
        or b.title ilike '%' || v_q || '%'
        or (v_pii and (
              coalesce(b.c_name, b.contact_name) ilike '%' || v_q || '%'
              or b.work_phone ilike '%' || v_q || '%'
              or b.work_email ilike '%' || v_q || '%'))
      )
  ),
  page as (
    select s.* from scoped s order by s.date_create desc nulls last, s.id desc
    limit v_limit offset greatest(coalesce(p_offset, 0), 0)
  ),
  rows as (
    select p.date_create, p.id,
      jsonb_build_object(
        'deal_id', p.id,
        'title', p.title,
        'date_create', p.date_create,
        'contact_id', p.contact_id,
        'contact_name', case when v_pii then coalesce(nullif(btrim(p.c_name), ''), nullif(btrim(p.contact_name), '')) end,
        'project', p.project_raw,
        'junk_comment', public.bx_uf_text(p.raw, v_jc),
        'manager_comment', public.bx_uf_text(p.raw, v_mc),
        'comment', p.comments,
        'work_phone', case when v_pii then p.work_phone end,
        'work_email', case when v_pii then p.work_email end,
        'stage_id', p.stage_id,
        'stage', s.name,
        'junk_stage', public.bx_uf_text(p.raw, v_js)
      ) as j
    from page p
    left join public.bx_stages s on s.id = p.stage_id and s.category_id = 0
  )
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'can_view_pii', v_pii,
      'since', v_since,
      'total', (select count(*) from scoped),
      'total_base', (select count(*) from base),
      'limit', v_limit,
      'offset', greatest(coalesce(p_offset, 0), 0),
      'contacts_synced', (select count(*) from base where c_name is not null or work_phone is not null or work_email is not null),
      'fields', jsonb_build_object('junk_comment', v_jc, 'manager_comment', v_mc, 'junk_stage', v_js),
      'projects', coalesce((select jsonb_agg(x.p order by x.p) from (select distinct project_raw as p from base where project_raw is not null) x), '[]'::jsonb),
      'stages', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.stage_id, 'name', coalesce(st.name, x.stage_id), 'count', x.n) order by st.sort nulls last, x.stage_id)
        from (select stage_id, count(*) as n from base group by stage_id) x
        left join public.bx_stages st on st.id = x.stage_id and st.category_id = 0
      ), '[]'::jsonb),
      'generated_at', now()
    ),
    'rows', coalesce((select jsonb_agg(r.j order by r.date_create desc nulls last, r.id desc) from rows r), '[]'::jsonb)
  ) into v_out;

  return v_out;
end
$fn$;

revoke all on function public.cold_leads_report(integer, integer, text, text, text) from public, anon;
grant execute on function public.cold_leads_report(integer, integer, text, text, text) to authenticated, service_role;
