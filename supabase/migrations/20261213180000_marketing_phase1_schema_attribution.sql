-- Marketing Module Phase 1 — სქემა, ატრიბუციის RPC და marketing_analytics უფლება.
-- ადიტიური, ერთ ტრანზაქციაში ეტევა (CONCURRENTLY / VACUUM არ არის).
-- bitrix-sync-ს არ ეხება. ფრონტის მარკეტინგის ტაბებს არ ამატებს.
--
-- გაყიდული ეტაპები 7–10 = digital_sales J-ის იგივე ოთხი ეტაპი
-- (UC_JZUOYF, UC_TDFF5K, UC_41XZPE, WON). გაუქმება (30) და ბინის ცვლილება (31) არ შედის.
-- ჯავშანი = UC_5MVO1H, UC_CJOUU6, UC_VBOXJO.
-- is_booked = ოდესმე დაჯავშნა (ისტორია, booked_at, ან მიმდინარე ჯავშანი/გაყიდვა).
-- is_currently_booked = მიმდინარე stage_id სამ ჯავშნის ეტაპშია.
-- წაგებული = bx_stages junk (semantics F/failure/apology ან grp lost), 30/31/19-ის გარეშე.

-- ---------------------------------------------------------------------
-- მოდული და რეპორტის უფლება
-- ---------------------------------------------------------------------
update public.modules
set enabled = true
where key = 'marketing';

create or replace function public.enforce_gdvali_super_admin()
returns trigger
language plpgsql
set search_path = public as $$
begin
  if lower(coalesce(new.email, '')) = 'g.dvali@biograpi.ge' then
    new.role := 'super_admin';
    new.active := true;
    new.modules := array['sales','marketing','finance','operations','admin'];
    new.reports := array[
      'overview','sales_report','cancellations_report','apartment_changes_report',
      'funnel','lead_cycle','deals','booking_sla','digital_sales','marketing_analytics'
    ];
    new.project_scope := '{}';
    new.can_export := true;
    new.can_view_pii := true;
  end if;
  return new;
end $$;

-- ტრიგერი profiles_protect_gdvali უკვე enforce_gdvali_super_admin-ს იძახებს.
-- არსებულ დაცულ სტრიქონს ახალი 10 რეპორტი მაშინვე ეწერება.
update public.profiles
set email = email
where lower(email) = 'g.dvali@biograpi.ge';

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare first_user boolean;
declare privileged boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  privileged := first_user or lower(coalesce(new.email, '')) = 'g.dvali@biograpi.ge';
  insert into public.profiles (id, email, full_name, role, modules, reports, project_scope, can_export, can_view_pii)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when privileged then 'super_admin' else 'viewer' end,
    case when privileged then array['sales','marketing','finance','operations','admin'] else '{}' end,
    case when privileged then array[
      'overview','sales_report','cancellations_report','apartment_changes_report',
      'funnel','lead_cycle','deals','booking_sla','digital_sales','marketing_analytics'
    ] else '{}' end,
    '{}',
    privileged,
    privileged
  )
  on conflict (id) do nothing;
  return new;
end $$;

update public.profiles
set reports = array_append(coalesce(reports, '{}'), 'marketing_analytics')
where active
  and role in ('super_admin', 'admin')
  and not ('marketing_analytics' = any (coalesce(reports, '{}')));

-- ---------------------------------------------------------------------
-- ცხრილები
-- ---------------------------------------------------------------------
create table if not exists public.marketing_spend_daily (
  day            date not null,
  platform       text not null check (platform in ('meta', 'google', 'tiktok', 'offline', 'other')),
  account_id     text not null default '',
  account_name   text,
  campaign_id    text not null default '',
  campaign_name  text,
  adset_id       text not null default '',
  adset_name     text,
  ad_id          text not null default '',
  ad_name        text,
  channel        text,
  spend          numeric(14,4) not null default 0,
  currency       text not null default 'USD',
  impressions    bigint not null default 0,
  reach          bigint not null default 0,
  clicks         bigint not null default 0,
  link_clicks    bigint not null default 0,
  results        bigint not null default 0,
  result_type    text,
  project        text,
  source         text not null default 'api',
  imported_at    timestamptz not null default now(),
  primary key (day, platform, account_id, campaign_id, adset_id, ad_id)
);

create index if not exists marketing_spend_daily_day_platform_idx
  on public.marketing_spend_daily (day, platform);
create index if not exists marketing_spend_daily_campaign_idx
  on public.marketing_spend_daily (campaign_id)
  where campaign_id <> '';

create table if not exists public.communiq_calls_daily (
  day                   date not null,
  queue                 text not null check (queue in ('ქოლცენტრი', 'Sales', 'CX')),
  direction             text not null default 'in' check (direction in ('in', 'out', 'missed')),
  calls_total           integer not null default 0,
  calls_answered        integer not null default 0,
  calls_missed          integer not null default 0,
  calls_unique_numbers  integer not null default 0,
  talk_seconds          bigint not null default 0,
  avg_wait_seconds      numeric(10,2),
  leads_created         integer,
  project               text,
  source                text not null default 'api',
  imported_at           timestamptz not null default now(),
  primary key (day, queue, direction)
);

create index if not exists communiq_calls_daily_day_queue_idx
  on public.communiq_calls_daily (day, queue);

create table if not exists public.marketing_external_factors (
  period_start  date not null,
  period_grain  text not null check (period_grain in ('month', 'quarter', 'year')),
  factor_key    text not null,
  dimension     text not null default '',
  value         numeric(18,4),
  unit          text,
  value_text    text,
  source        text not null default 'manual',
  note          text,
  updated_by    uuid references auth.users(id) on delete set null,
  updated_at    timestamptz not null default now(),
  primary key (period_start, period_grain, factor_key, dimension)
);

create index if not exists marketing_external_factors_factor_period_idx
  on public.marketing_external_factors (factor_key, period_start);

-- ---------------------------------------------------------------------
-- RLS და grants
-- spend / calls იწერება მხოლოდ service_role-ით (authenticated-ს ჩაწერის უფლება არ აქვს,
-- RLS კი ჩაწერის პოლისის გარეშე უარყოფს). service_role Supabase-ში RLS-ს გვერდს უვლის.
-- project IS NULL = საერთო სტრიქონი, პროექტის სკოპი არ ჭრის.
-- ---------------------------------------------------------------------
alter table public.marketing_spend_daily enable row level security;
alter table public.communiq_calls_daily enable row level security;
alter table public.marketing_external_factors enable row level security;

drop policy if exists marketing_spend_daily_read on public.marketing_spend_daily;
create policy marketing_spend_daily_read on public.marketing_spend_daily
  for select to authenticated
  using (
    (select public.has_module('marketing'))
    and (select public.has_report('marketing_analytics'))
    and (
      project is null
      or (select public.sees_all_projects())
      or public.project_allowed(project)
    )
  );

drop policy if exists communiq_calls_daily_read on public.communiq_calls_daily;
create policy communiq_calls_daily_read on public.communiq_calls_daily
  for select to authenticated
  using (
    (select public.has_module('marketing'))
    and (select public.has_report('marketing_analytics'))
    and (
      project is null
      or (select public.sees_all_projects())
      or public.project_allowed(project)
    )
  );

drop policy if exists marketing_external_factors_read on public.marketing_external_factors;
create policy marketing_external_factors_read on public.marketing_external_factors
  for select to authenticated
  using (
    (select public.has_module('marketing'))
    and (select public.has_report('marketing_analytics'))
  );

drop policy if exists marketing_external_factors_insert on public.marketing_external_factors;
create policy marketing_external_factors_insert on public.marketing_external_factors
  for insert to authenticated
  with check (
    (select public.is_admin())
    and (select public.has_module('marketing'))
    and (select public.has_report('marketing_analytics'))
  );

drop policy if exists marketing_external_factors_update on public.marketing_external_factors;
create policy marketing_external_factors_update on public.marketing_external_factors
  for update to authenticated
  using (
    (select public.is_admin())
    and (select public.has_module('marketing'))
    and (select public.has_report('marketing_analytics'))
  )
  with check (
    (select public.is_admin())
    and (select public.has_module('marketing'))
    and (select public.has_report('marketing_analytics'))
  );

revoke all on table public.marketing_spend_daily from public, anon;
revoke all on table public.communiq_calls_daily from public, anon;
-- CREATE TABLE-ის ნაგულისხმევი ALL authenticated-ს DELETE/TRUNCATE-საც ტოვებს.
-- TRUNCATE RLS-ს არ ემორჩილება, ამიტომ ჯერ ყველაფერი ჩამოერთმევა და მერე მხოლოდ SELECT/INSERT/UPDATE ბრუნდება.
revoke all on table public.marketing_external_factors from public, anon, authenticated;

revoke insert, update, delete, truncate, references, trigger
  on table public.marketing_spend_daily, public.communiq_calls_daily from authenticated;

grant select on table public.marketing_spend_daily to authenticated;
grant select on table public.communiq_calls_daily to authenticated;
grant select, insert, update on table public.marketing_external_factors to authenticated;

grant all on table public.marketing_spend_daily to service_role;
grant all on table public.communiq_calls_daily to service_role;
grant all on table public.marketing_external_factors to service_role;

-- ---------------------------------------------------------------------
-- პლატფორმის კლასიფიკაცია. მხოლოდ ატრიბუციის RPC იყენებს — კლიენტს EXECUTE არ აქვს.
-- ---------------------------------------------------------------------
create or replace function public.marketing_classify_platform(p_blob text)
returns text
language sql
immutable
set search_path = public
as $fn$
  select case
    when p_blob is null or btrim(p_blob) = '' then 'other'
    when lower(p_blob) ~ '(facebook|instagram|\minsta\M|\mfb\M|\mig\M|\mmeta\M)' then 'meta'
    when lower(p_blob) ~ '(google|adwords|youtube|\mgads\M|\mgclid\M|\mgbraid\M)' then 'google'
    when lower(p_blob) ~ '(tiktok|tik-tok)' then 'tiktok'
    when lower(p_blob) ~ '(\morganic\M|\mseo\M)' then 'organic'
    when lower(p_blob) ~ '(referr|partner|broker|ბროკერ|რეფერალ|რეკომენდ)' then 'referral'
    when lower(p_blob) ~ '(phone|\mcall\M|ზარი|communiq|ქოლცენტრ)' then 'phone'
    when lower(p_blob) ~ '(offline|billboard|\mooh\M|ოფის|გარე რეკლამა|\msolo\M)' then 'offline'
    when lower(p_blob) ~ '(website|webform|\mweb\M|ვებ|საიტ|\mdirect\M|respond|linkedin|jivo|ონლაინ მედია)' then 'website'
    else 'other'
  end
$fn$;

revoke all on function public.marketing_classify_platform(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ატრიბუცია. ერთი სტრიქონი გარიგებაზე, id-ის ზრდის მიხედვით (PostgREST-ის 1000-იანი გვერდი).
-- პრიორიტეტი: UTM → Meta UF (1785410070026…0157982) → GCLID/GBRAID → source_id → info_channel → unknown.
-- PII არ ბრუნდება: სახელი, პირადი ნომერი, ტელეფონი, ელ-ფოსტა, კომენტარი, ნედლი raw.
-- category_id int-ია; Pipeline 0 = 0. პროექტის სკოპი digital_sales_month_deals-ის იგივე წესია.
-- p_date_mode: created = date_create თბილისის დღე; contract = contract_date (მხოლოდ შევსებული).
-- ---------------------------------------------------------------------
drop function if exists public.marketing_deal_attribution(date, date);

create or replace function public.marketing_deal_attribution(
  p_from date default null,
  p_to date default null,
  p_date_mode text default 'created'
)
returns table (
  deal_id bigint,
  date_create_tbilisi date,
  stage_id text,
  project_raw text,
  contract_date date,
  contract_cancel_date date,
  price numeric,
  source_id text,
  source_name text,
  info_channel text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  meta_campaign_id text,
  meta_campaign_name text,
  meta_adset_id text,
  meta_adset_name text,
  meta_ad_id text,
  meta_ad_name text,
  meta_lead_id text,
  gclid text,
  gbraid text,
  google_click_time text,
  attr_method text,
  attr_platform text,
  attr_campaign_id text,
  attr_campaign_name text,
  is_sold boolean,
  is_booked boolean,
  is_currently_booked boolean,
  booked_at timestamptz,
  is_lost boolean,
  demo_country text,
  demo_citizenship text,
  demo_gender text,
  demo_employment text
)
language plpgsql
stable
security definer
set search_path = public
as $fn$
#variable_conflict use_column
begin
  if not (public.has_module('marketing') and public.has_report('marketing_analytics')) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  if p_date_mode is null or p_date_mode not in ('created', 'contract') then
    raise exception 'p_date_mode უნდა იყოს created ან contract' using errcode = '22023';
  end if;

  return query
  with raw_deals as (
    select
      d.id,
      (d.date_create at time zone 'Asia/Tbilisi')::date as created_day,
      d.stage_id as stage_code,
      d.project_raw as project_value,
      d.contract_date as contract_on,
      d.contract_cancel_date as cancel_on,
      d.price as price_value,
      nullif(btrim(d.source_id), '') as source_code,
      nullif(btrim(d.source_name), '') as source_label,
      nullif(btrim(d.info_channel), '') as channel_label,
      nullif(btrim(d.utm_source), '') as utm_src,
      nullif(btrim(d.utm_medium), '') as utm_med,
      nullif(btrim(d.utm_campaign), '') as utm_cmp,
      nullif(btrim(d.utm_content), '') as utm_cnt,
      nullif(btrim(d.utm_term), '') as utm_trm,
      nullif(btrim(d.raw->>'UF_CRM_1785410070026'), '') as meta_cmp_id,
      nullif(btrim(d.raw->>'UF_CRM_1785410122809'), '') as meta_cmp_name,
      nullif(btrim(d.raw->>'UF_CRM_1785410090888'), '') as meta_set_id,
      nullif(btrim(d.raw->>'UF_CRM_1785410140936'), '') as meta_set_name,
      nullif(btrim(d.raw->>'UF_CRM_1785410107792'), '') as meta_ad,
      nullif(btrim(d.raw->>'UF_CRM_1785410157982'), '') as meta_ad_label,
      nullif(btrim(d.raw->>'UF_CRM_1785410175153'), '') as meta_lead,
      nullif(btrim(d.raw->>'UF_CRM_1795443660'), '') as click_gclid,
      nullif(btrim(d.raw->>'UF_CRM_1795443713'), '') as click_gbraid,
      nullif(btrim(d.raw->>'UF_CRM_1795443764'), '') as click_time,
      nullif(btrim(d.raw->>'UF_CRM_1686574329354'), '') as country_value,
      nullif(btrim(d.raw->>'UF_CRM_1690899426363'), '') as citizenship_value,
      nullif(btrim(d.raw->>'UF_CRM_1686211436896'), '') as gender_value,
      nullif(btrim(d.raw->>'UF_CRM_1686318594349'), '') as employment_value,
      coalesce(d.stage_id in ('UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON'), false) as sold_flag,
      (
        d.booked_at is not null
        or coalesce(d.stage_id in (
          'UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO',
          'UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON'
        ), false)
        or booked_hist.seen is true
      ) as ever_booked,
      coalesce(d.stage_id in ('UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO'), false) as current_booked,
      d.booked_at as booked_stamp,
      (
        d.stage_id is not null
        and d.stage_id not in (
          '30', '31', '19',
          'UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON',
          'UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO'
        )
        and (
          d.stage_id ~ '(^|:)LOSE$'
          or coalesce(s.grp, '') = 'lost'
          or coalesce(s.semantics, '') in ('F', 'failure', 'apology')
          or coalesce(s.name, '') ~* '^trash$'
        )
      ) as lost_flag
    from public.deals d
    left join public.bx_stages s on s.id = d.stage_id and s.category_id = 0
    left join lateral (
      select true as seen
      from public.deal_stage_history h
      where h.deal_id = d.id
        and coalesce(h.category_id, 0) = 0
        and h.stage_id in ('UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO')
      limit 1
    ) booked_hist on true
    where d.category_id = 0
      and (public.sees_all_projects() or public.project_allowed(d.project_raw))
      and case p_date_mode
        when 'contract' then
          d.contract_date is not null
          and (p_from is null or d.contract_date >= p_from)
          and (p_to is null or d.contract_date <= p_to)
        else
          (p_from is null or (d.date_create at time zone 'Asia/Tbilisi')::date >= p_from)
          and (p_to is null or (d.date_create at time zone 'Asia/Tbilisi')::date <= p_to)
      end
  ),
  marked as (
    select r.*,
      case
        when r.utm_src is not null or r.utm_med is not null or r.utm_cmp is not null
          or r.utm_cnt is not null or r.utm_trm is not null then 'utm'
        when r.meta_cmp_id is not null or r.meta_cmp_name is not null
          or r.meta_set_id is not null or r.meta_set_name is not null
          or r.meta_ad is not null or r.meta_ad_label is not null then 'meta_uf'
        when r.click_gclid is not null or r.click_gbraid is not null then 'google_click'
        when r.source_code is not null and r.source_code <> 'UNKNOWN' then 'source'
        when r.channel_label is not null then 'info_channel'
        else 'unknown'
      end as method_code
    from raw_deals r
  )
  select
    m.id,
    m.created_day,
    m.stage_code,
    m.project_value,
    m.contract_on,
    m.cancel_on,
    m.price_value,
    m.source_code,
    m.source_label,
    m.channel_label,
    m.utm_src,
    m.utm_med,
    m.utm_cmp,
    m.utm_cnt,
    m.utm_trm,
    m.meta_cmp_id,
    m.meta_cmp_name,
    m.meta_set_id,
    m.meta_set_name,
    m.meta_ad,
    m.meta_ad_label,
    m.meta_lead,
    m.click_gclid,
    m.click_gbraid,
    m.click_time,
    m.method_code,
    case m.method_code
      when 'meta_uf' then 'meta'
      when 'google_click' then 'google'
      when 'unknown' then 'unknown'
      when 'utm' then public.marketing_classify_platform(concat_ws(' ', m.utm_src, m.utm_med))
      when 'source' then case
        when m.source_code in ('UC_M0XL7H', '23', 'UC_N44GW4', '2|FBINSTAGRAMDIRECT') then 'meta'
        when m.source_code in (
          'WEBFORM', '18', '5', 'UC_H7GWVQ', 'WEB_3D_TOUR', '20', '22', '17', '9', '10', '6', 'CALLBACK'
        ) then 'website'
        when m.source_code = 'CALL' then 'phone'
        when m.source_code in ('1', '14', '7') then 'offline'
        else public.marketing_classify_platform(m.source_label)
      end
      when 'info_channel' then public.marketing_classify_platform(m.channel_label)
      else 'unknown'
    end,
    case
      when m.method_code = 'utm' and m.utm_cmp ~ '^[0-9]+$' then m.utm_cmp
      when m.method_code = 'meta_uf' then m.meta_cmp_id
      else null::text
    end,
    case m.method_code
      when 'utm' then m.utm_cmp
      when 'meta_uf' then m.meta_cmp_name
      else null::text
    end,
    m.sold_flag,
    m.ever_booked,
    m.current_booked,
    m.booked_stamp,
    m.lost_flag,
    m.country_value,
    m.citizenship_value,
    m.gender_value,
    m.employment_value
  from marked m
  order by m.id asc;
end
$fn$;

revoke all on function public.marketing_deal_attribution(date, date, text) from public, anon;
grant execute on function public.marketing_deal_attribution(date, date, text) to authenticated;
grant execute on function public.marketing_deal_attribution(date, date, text) to service_role;
