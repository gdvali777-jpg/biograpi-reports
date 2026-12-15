-- Contact deals report ("კონტაქტის გარიგებები") — DRAFT v4 (performance rewrite), NOT APPLIED.
-- Additive only: one config row in app_settings and one new read-only RPC. No table or column is
-- created, no existing function, view or profile row is changed, and deals_safe / deals_safe_page /
-- every existing report number stay untouched.
--
-- Data source: public.deals (category_id = 0), public.deal_stage_history, public.bx_stages.
-- Contact name = deals.contact_name (already synced by bitrix-sync). No contacts table is needed.
-- Contact name is returned ONLY when public.can_view_pii(); otherwise the key is JSON null.
-- Never returned: title, comments, personal_id, phones, e-mails, raw.
--
-- Permission (GD decision, relayed via PO; confirmed by GD's approval of this SQL): everyone with the
-- sales module (has_module('sales')), respecting the existing project scope. No new report key; no
-- profile row and no existing function is modified. Names only when can_view_pii(), server-side.

-- 1) trigger stage ids: explicit list in config (no name matching anywhere) ----------------------
-- The nightly bx_stages sync surfaces new Bitrix stages in public.bx_stages (and the admin page lists
-- them). A new trigger stage is NOT picked up by name: an admin/GD adds its id to this list
-- (a config change, no redeploy). Default = the two known trigger stages.
insert into public.app_settings (key, value)
values ('contact_deals', jsonb_build_object('trigger_stage_ids', jsonb_build_array('UC_C7O4PK', '27')))
on conflict (key) do nothing;

-- 2) the report RPC -----------------------------------------------------------------------------
-- SECURITY DEFINER (like deals_safe_page): authenticated has no table grant on public.deals, so the
-- function is the only read path. Gates, in this order: has_module('sales')
-- (42501 otherwise); project scope per deal (sees_all_projects() OR project_allowed(project_raw));
-- names only when can_view_pii().
-- p_from / p_to: Tbilisi calendar days, inclusive, both nullable (= all time). They filter on the
-- date the trigger deal entered its CURRENT trigger stage = latest deal_stage_history row of that
-- stage, fallback deals.date_create (counted in meta.fallback_trigger_deals).
-- Everything else (project / manager / stage / "only to check" filters, KPI cards) is computed in the
-- client from the returned contacts, so the numbers on screen always add up with what is listed.
create or replace function public.contact_deals_report(p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_pii boolean;
  v_all boolean;
  v_cap constant integer := 3000;
  v_trig text[];
  v_out jsonb;
begin
  if not (select public.has_module('sales')) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'არასწორი პერიოდი' using errcode = '22023';
  end if;
  -- permission helpers are evaluated ONCE per call (not per row)
  v_pii := (select public.can_view_pii());
  v_all := (select public.sees_all_projects());

  select coalesce(array_agg(e.v), array['UC_C7O4PK', '27']::text[])
    into v_trig
  from public.app_settings a,
       jsonb_array_elements_text(case when jsonb_typeof(a.value->'trigger_stage_ids') = 'array' then a.value->'trigger_stage_ids' else '[]'::jsonb end) as e(v)
  where a.key = 'contact_deals';
  if coalesce(cardinality(v_trig), 0) = 0 then v_trig := array['UC_C7O4PK', '27']; end if;

  with
  -- trigger stages: explicit stage ids only (app_settings 'contact_deals' -> trigger_stage_ids),
  -- no name matching. Only ids that exist as pipeline-0 stages count.
  trig_ids as materialized (
    select s.id
    from public.bx_stages s
    where s.category_id = 0
      and s.id = any (v_trig)
  ),
  shown as materialized (
    select s.id, s.name
    from public.bx_stages s
    where s.category_id = 0
      and (
        s.id in (select id from trig_ids)
        or s.id in ('NEW','UC_UP3XBX','UC_71FU45','UC_5MVO1H','UC_CJOUU6','UC_VBOXJO','UC_JZUOYF','UC_TDFF5K','UC_41XZPE','WON')
      )
  ),
  -- every pipeline-0 deal, read ONCE (deals is 227 MB; scanning it per contact was the slow part)
  d0 as materialized (
    select d.id, d.contact_id, d.stage_id, d.project_raw, d.block, d.floor, d.apartment_no, d.apartment,
           d.amount, d.price, d.total_price, d.assigned_name, d.date_create, d.date_modify, d.contact_name
    from public.deals d
    where d.category_id = 0
  ),
  -- latest entry per (deal_id, stage_id), computed ONCE for the pipeline-0 deals only
  hist as materialized (
    select h.deal_id, h.stage_id, max(h.created_time) as last_in
    from public.deal_stage_history h
    where h.deal_id in (select id from d0)
    group by h.deal_id, h.stage_id
  ),
  trig as (
    select d.contact_id,
           coalesce(h.last_in, d.date_create) as entered_at
    from d0 d
    left join hist h on h.deal_id = d.id and h.stage_id = d.stage_id
    where d.contact_id is not null and d.contact_id <> 0
      and d.stage_id in (select id from trig_ids)
      and (v_all or public.project_allowed(d.project_raw))
  ),
  sel as materialized (
    select distinct t.contact_id
    from trig t
    where (p_from is null or (t.entered_at at time zone 'Asia/Tbilisi')::date >= p_from)
      and (p_to   is null or (t.entered_at at time zone 'Asia/Tbilisi')::date <= p_to)
  ),
  cdeals as materialized (
    select d.id, d.contact_id, d.stage_id, s.name as stage_name,
           d.project_raw, d.block, d.floor,
           coalesce(nullif(btrim(d.apartment_no), ''), nullif(btrim(d.apartment), '')) as apartment_no,
           -- same order as excelPrice(): amount, price, total_price; first non-zero, else first non-null
           coalesce(nullif(d.amount, 0), nullif(d.price, 0), nullif(d.total_price, 0), d.amount, d.price, d.total_price) as price_usd,
           d.assigned_name,
           coalesce(h.last_in, d.date_create) as stage_at,
           (h.last_in is null) as is_fallback,
           (d.stage_id in (select id from trig_ids)) as is_trigger
    from d0 d
    join sel on sel.contact_id = d.contact_id
    join shown s on s.id = d.stage_id
    left join hist h on h.deal_id = d.id and h.stage_id = d.stage_id
    where (v_all or public.project_allowed(d.project_raw))
  ),
  -- contracted = ANY pipeline-0 deal of the contact (any date, any project) whose CURRENT stage is a contracted-group stage.
  -- Checked across ALL of the contact's pipeline-0 deals, including deals outside the caller's project scope;
  -- only the boolean leaves the function, so a scoped user gets yes/no and no hidden deal details.
  -- One grouped pass; a selected contact always has at least one pipeline-0 deal, so the left join never misses.
  flags as (
    select d.contact_id,
           bool_or(d.stage_id in ('UC_JZUOYF','UC_TDFF5K','UC_41XZPE','WON')) as has_contracted
    from d0 d
    join sel on sel.contact_id = d.contact_id
    group by d.contact_id
  ),
  -- contact name: ONE pass. Same rule as before: the contact's most recently modified deal (any pipeline)
  -- that has a non-empty contact_name.
  names as materialized (
    select distinct on (x.contact_id) x.contact_id, nullif(btrim(x.contact_name), '') as contact_name
    from public.deals x
    where v_pii
      and x.contact_id in (select contact_id from sel)
      and nullif(btrim(x.contact_name), '') is not null
    order by x.contact_id, x.date_modify desc nulls last, x.id desc
  ),
  per as (
    select c.contact_id,
           count(*) as deal_count,
           array_agg(distinct c.stage_id) filter (where c.is_trigger) as trigger_stages,
           bool_or(c.stage_id = 'UC_C7O4PK') as has_c7,
           max(c.stage_at) filter (where c.is_trigger) as last_trigger_at,
           jsonb_agg(
             jsonb_build_object(
               'deal_id', c.id,
               'stage_id', c.stage_id,
               'stage_name', c.stage_name,
               'is_trigger', c.is_trigger,
               'project_raw', c.project_raw,
               'block', c.block,
               'floor', c.floor,
               'apartment_no', c.apartment_no,
               'price_usd', c.price_usd,
               'manager', c.assigned_name,
               'stage_at', c.stage_at,
               'stage_at_is_fallback', c.is_fallback
             )
             order by c.stage_at desc nulls last, c.id desc
           ) as deals
    from cdeals c
    group by c.contact_id
  ),
  crows as (
    select p.contact_id, p.last_trigger_at,
           jsonb_build_object(
             'contact_id', p.contact_id,
             -- PII gate: names are looked up only for can_view_pii() callers (names CTE is empty otherwise); everybody else gets JSON null.
             'contact_name', case when v_pii then n.contact_name else null end,
             'deal_count', p.deal_count,
             'trigger_stages', to_jsonb(p.trigger_stages),
             'has_contracted', f.has_contracted,
             'flagged', (coalesce(p.has_c7, false) and not f.has_contracted),
             'last_trigger_at', p.last_trigger_at,
             'deals', p.deals
           ) as j
    from per p
    join flags f on f.contact_id = p.contact_id
    left join names n on n.contact_id = p.contact_id
  )
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'can_view_pii', v_pii,
      'from', p_from,
      'to', p_to,
      'basis', 'stage_entered_at',
      'total_contacts', (select count(*) from crows),
      'truncated', (select count(*) from crows) > v_cap,
      'fallback_trigger_deals', (select count(*) from cdeals where is_trigger and is_fallback),
      'trigger_stage_ids', to_jsonb(v_trig),
      'cap', v_cap,
      'generated_at', now()
    ),
    'contacts', coalesce((
      select jsonb_agg(r.j order by r.last_trigger_at desc nulls last, r.contact_id)
      from (select * from crows order by last_trigger_at desc nulls last, contact_id limit v_cap) r
    ), '[]'::jsonb)
  ) into v_out;

  return v_out;
end
$fn$;

revoke all on function public.contact_deals_report(date, date) from public, anon;
grant execute on function public.contact_deals_report(date, date) to authenticated, service_role;
