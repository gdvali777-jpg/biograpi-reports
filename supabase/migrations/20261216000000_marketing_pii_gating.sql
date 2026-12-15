-- DRAFT v2 — NOT EXECUTED. RP-10 marketing PII gating (PO answers applied).
-- 1) public.marketing_deal_attribution: row-level PII nulled when public.can_view_pii() is false:
--      meta_lead_id, gclid, gbraid, demo_country, demo_citizenship, demo_gender, demo_employment.
--    google_click_time, Meta campaign/adset/ad ids and names stay visible. wbraid is not returned.
--    Adds ONE trailing column has_ad_id boolean (non-PII), computed from the ungated ids, so the
--    ID-table row membership stays identical for viewers without PII.
--    Adding a column changes the RETURNS TABLE type, so this is DROP + CREATE (not CREATE OR REPLACE).
--    Grants are re-applied exactly as live today: postgres, authenticated, service_role (no anon/PUBLIC).
-- 2) NEW public.marketing_demographics(date, date, text) returns jsonb: counts only
--    (citizenship, country, and the sold-cohort subsets used by the "sold" fill-rate KPIs),
--    same cohort/date-mode/project-scope semantics as marketing_deal_attribution, same gate/42501.
-- Base definition = live pg_get_functiondef, md5 932ac6be5f1c81e5a03b09015f7de47d.
-- Needs GD approval of the exact sha256 before any dry run.

drop function if exists public.marketing_deal_attribution(date, date, text);

CREATE FUNCTION public.marketing_deal_attribution(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_date_mode text DEFAULT 'created'::text)
 RETURNS TABLE(deal_id bigint, date_create_tbilisi date, stage_id text, project_raw text, contract_date date, contract_cancel_date date, price numeric, source_id text, source_name text, info_channel text, utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text, meta_campaign_id text, meta_campaign_name text, meta_adset_id text, meta_adset_name text, meta_ad_id text, meta_ad_name text, meta_lead_id text, gclid text, gbraid text, google_click_time text, attr_method text, attr_platform text, attr_campaign_id text, attr_campaign_name text, is_sold boolean, is_booked boolean, is_currently_booked boolean, booked_at timestamp with time zone, is_lost boolean, is_waitlist boolean, is_cancelled boolean, is_trash boolean, is_digital boolean, is_excluded boolean, demo_country text, demo_citizenship text, demo_gender text, demo_employment text, has_ad_id boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  -- RP-10: evaluated ONCE per call (same pattern as contact_deals_report v_pii)
  v_pii boolean;
begin
  if not (public.has_module('marketing') and public.has_report('marketing_analytics')) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  if p_date_mode is null or p_date_mode not in ('created', 'contract') then
    raise exception 'p_date_mode უნდა იყოს created ან contract' using errcode = '22023';
  end if;

  v_pii := coalesce((select public.can_view_pii()), false);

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
      nullif(btrim(d.type_id), '') as type_code,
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
      -- is_waitlist: აშკარა სია. 28 (საკენის პენტჰაუსი) და 45 (1824) grp='lead'-ია.
      -- სახელის წესი იჭერს ტიპოებს მომლოდ / მომლდოინ / მომლოდნიეთა. grp მარტო არ გამოიყენება.
      (
        coalesce(d.stage_id in (
          '22', '23', '28', '29', '32', '34', '35', '36', '38', '39', '40',
          '42', '43', '44', '45', '47', '48', '49', '50', '51', '52'
        ), false)
        or coalesce(s.name, '') ~ 'მომლოდ|მომლდოინ|მომლოდნიეთა'
      ) as waitlist_flag,
      coalesce(d.stage_id in ('30', '31', '19'), false) as cancelled_flag,
      coalesce(d.stage_id = '21', false) as trash_flag,
      coalesce(public.digital_sales_class_source(nullif(btrim(d.source_id), ''), nullif(btrim(d.info_channel), '')) = 'digital', false) as digital_flag,
      -- is_excluded მხოლოდ Solo. ნოე created: 3. სულ: 25. 7 და CALL/1+გარე რეკლამა არა.
      -- ცარიელ source_id-ზე შედარება NULL-ია, ამიტომ ორივე ფლაგი false-ზე ჯდება.
      coalesce(nullif(btrim(d.source_id), '') = '14', false) as excluded_flag,
      (
        coalesce(d.stage_id, '') ~ '(^|:)LOSE$'
        or coalesce(s.grp, '') = 'lost'
        or coalesce(s.semantics, '') in ('F', 'failure', 'apology')
        or coalesce(s.name, '') ~* '^trash$'
      ) as failure_flag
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
      -- is_lost: failure, მაგრამ waitlist-ის, გაუქმების (30/31/19), გაყიდვის და ჯავშნის გარეშე.
      -- LOSE რჩება. Trash (21) რჩება — is_trash ცალკე ფლაგია.
      (
        r.stage_code is not null
        and not r.waitlist_flag
        and not r.cancelled_flag
        and not r.sold_flag
        and r.stage_code not in ('UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO')
        and r.failure_flag
      ) as lost_flag,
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
    case when v_pii then m.meta_lead end,
    case when v_pii then m.click_gclid end,
    case when v_pii then m.click_gbraid end,
    m.click_time,
    m.method_code,
    case m.method_code
      when 'meta_uf' then 'meta'
      when 'google_click' then 'google'
      when 'unknown' then 'unknown'
      when 'utm' then public.marketing_classify_platform(concat_ws(' ', m.utm_src, m.utm_med))
      when 'source' then public.marketing_source_channel(m.source_code, m.source_label, m.type_code)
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
    m.waitlist_flag,
    m.cancelled_flag,
    m.trash_flag,
    m.digital_flag,
    m.excluded_flag,
    case when v_pii then m.country_value end,
    case when v_pii then m.citizenship_value end,
    case when v_pii then m.gender_value end,
    case when v_pii then m.employment_value end,
    -- RP-10 v2: non-PII row-membership flag for the ID table (dealHasAdId), computed from the UNGATED ids
    (m.meta_lead is not null or m.click_gclid is not null or m.click_gbraid is not null
      or m.meta_cmp_id is not null or m.meta_set_id is not null or m.meta_ad is not null)
  from marked m
  order by m.id asc;
end
$function$;

CREATE FUNCTION public.marketing_demographics(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_date_mode text DEFAULT 'created'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_out jsonb;
begin
  -- same gate and error as marketing_deal_attribution
  if not (public.has_module('marketing') and public.has_report('marketing_analytics')) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  if p_date_mode is null or p_date_mode not in ('created', 'contract') then
    raise exception 'p_date_mode უნდა იყოს created ან contract' using errcode = '22023';
  end if;

  -- counts only; no row-level data leaves this function. Normalisation mirrors
  -- src/lib/marketingCitizenship.ts (foldCitizenship / normalizeCitizenship / normalizeCountry).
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
      nullif(btrim(d.type_id), '') as type_code,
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
      -- is_waitlist: აშკარა სია. 28 (საკენის პენტჰაუსი) და 45 (1824) grp='lead'-ია.
      -- სახელის წესი იჭერს ტიპოებს მომლოდ / მომლდოინ / მომლოდნიეთა. grp მარტო არ გამოიყენება.
      (
        coalesce(d.stage_id in (
          '22', '23', '28', '29', '32', '34', '35', '36', '38', '39', '40',
          '42', '43', '44', '45', '47', '48', '49', '50', '51', '52'
        ), false)
        or coalesce(s.name, '') ~ 'მომლოდ|მომლდოინ|მომლოდნიეთა'
      ) as waitlist_flag,
      coalesce(d.stage_id in ('30', '31', '19'), false) as cancelled_flag,
      coalesce(d.stage_id = '21', false) as trash_flag,
      coalesce(public.digital_sales_class_source(nullif(btrim(d.source_id), ''), nullif(btrim(d.info_channel), '')) = 'digital', false) as digital_flag,
      -- is_excluded მხოლოდ Solo. ნოე created: 3. სულ: 25. 7 და CALL/1+გარე რეკლამა არა.
      -- ცარიელ source_id-ზე შედარება NULL-ია, ამიტომ ორივე ფლაგი false-ზე ჯდება.
      coalesce(nullif(btrim(d.source_id), '') = '14', false) as excluded_flag,
      (
        coalesce(d.stage_id, '') ~ '(^|:)LOSE$'
        or coalesce(s.grp, '') = 'lost'
        or coalesce(s.semantics, '') in ('F', 'failure', 'apology')
        or coalesce(s.name, '') ~* '^trash$'
      ) as failure_flag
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
  base as (
    select
      r.citizenship_value as cit,
      r.country_value as ctry,
      r.sold_flag as is_sold,
      -- client soldCohort = created.filter(d => dealStatus(d) === 'sold'):
      -- is_cancelled first, then is_waitlist, then is_sold
      (not r.cancelled_flag and not r.waitlist_flag and r.sold_flag) as sold_status
    from raw_deals r
  )
  select jsonb_build_object(
    'meta', jsonb_build_object('from', p_from, 'to', p_to, 'date_mode', p_date_mode),
    'citizenship', (
    with x as (
      select case when b.cit is null or regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'უცნობი' when lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'უცნობი' else coalesce((select a.lbl from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))), 'სხვა') end as label, case when b.cit is null or regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'unknown' when lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'unknown' when exists (select 1 from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))) then 'country' else 'unmatched' end as kind, (regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') <> '') as filled, b.is_sold
      from base b
      
    ),
    g as (
      select x.label, x.kind, count(*)::int as cnt, count(*) filter (where x.is_sold)::int as sold
      from x group by x.label, x.kind
    )
    select jsonb_build_object(
      'total', (select count(*) from x),
      'filled', (select count(*) from x where x.filled),
      'mapped', (select count(*) from x where x.kind = 'country'),
      'unknown', (select count(*) from x where x.kind = 'unknown'),
      'unmatched', (select count(*) from x where x.kind = 'unmatched'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('label', g.label, 'kind', g.kind, 'count', g.cnt, 'sold', g.sold)
                         order by case g.kind when 'country' then 0 when 'unmatched' then 1 else 2 end,
                                  g.cnt desc, g.label collate "ka-x-icu", g.label collate "C")
        from g), '[]'::jsonb)
    )
  ),
    'country', (
    with x as (
      select case when b.ctry is null or regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'უცნობი' when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') ~ '^[0-9]+$' then coalesce((select e.lbl from (values ('538', 'საქართველო'), ('539', 'აზერბაიჯანი'), ('540', 'რუსეთი'), ('541', 'სომხეთი'), ('542', 'ყაზახეთი'), ('543', 'ირანი'), ('544', 'ისრაელი'), ('545', 'დიდი ბრიტანეთი'), ('546', 'ჩინეთი'), ('547', 'უკრაინა'), ('548', 'იაპონია'), ('549', 'შუა აღმოსავლეთის ქვეყნები'), ('550', 'ინდოეთი'), ('551', 'გერმანია'), ('552', 'ნიდერლანდები'), ('553', 'საფრანგეთი'), ('554', 'ჩეხეთი'), ('555', 'პოლონეთი'), ('556', 'ესტონეთი'), ('557', 'ბელარუსია'), ('558', 'ლატვია'), ('559', 'იტალია'), ('560', 'საბერძნეთი'), ('561', 'აშშ'), ('562', 'კანადა'), ('563', 'ავსტრალია'), ('564', 'აფრიკის ქვეყნები'), ('565', 'სხვა'), ('609', 'თურქეთი'), ('617', 'ეგვიპტე')) e(id, lbl) where e.id = regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')), 'დაუმეპავი') else case when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') is null or regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'უცნობი' when lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'უცნობი' else coalesce((select a.lbl from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))), 'სხვა') end end as label, case when b.ctry is null or regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'unknown' when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') ~ '^[0-9]+$' then case when exists (select 1 from (values ('538', 'საქართველო'), ('539', 'აზერბაიჯანი'), ('540', 'რუსეთი'), ('541', 'სომხეთი'), ('542', 'ყაზახეთი'), ('543', 'ირანი'), ('544', 'ისრაელი'), ('545', 'დიდი ბრიტანეთი'), ('546', 'ჩინეთი'), ('547', 'უკრაინა'), ('548', 'იაპონია'), ('549', 'შუა აღმოსავლეთის ქვეყნები'), ('550', 'ინდოეთი'), ('551', 'გერმანია'), ('552', 'ნიდერლანდები'), ('553', 'საფრანგეთი'), ('554', 'ჩეხეთი'), ('555', 'პოლონეთი'), ('556', 'ესტონეთი'), ('557', 'ბელარუსია'), ('558', 'ლატვია'), ('559', 'იტალია'), ('560', 'საბერძნეთი'), ('561', 'აშშ'), ('562', 'კანადა'), ('563', 'ავსტრალია'), ('564', 'აფრიკის ქვეყნები'), ('565', 'სხვა'), ('609', 'თურქეთი'), ('617', 'ეგვიპტე')) e(id, lbl) where e.id = regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) then 'country' else 'unmatched' end else case when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') is null or regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'unknown' when lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'unknown' when exists (select 1 from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))) then 'country' else 'unmatched' end end as kind, (regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') <> '') as filled, b.is_sold
      from base b
      
    ),
    g as (
      select x.label, x.kind, count(*)::int as cnt, count(*) filter (where x.is_sold)::int as sold
      from x group by x.label, x.kind
    )
    select jsonb_build_object(
      'total', (select count(*) from x),
      'filled', (select count(*) from x where x.filled),
      'mapped', (select count(*) from x where x.kind = 'country'),
      'unknown', (select count(*) from x where x.kind = 'unknown'),
      'unmatched', (select count(*) from x where x.kind = 'unmatched'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('label', g.label, 'kind', g.kind, 'count', g.cnt, 'sold', g.sold)
                         order by case g.kind when 'country' then 0 when 'unmatched' then 1 else 2 end,
                                  g.cnt desc, g.label collate "ka-x-icu", g.label collate "C")
        from g), '[]'::jsonb)
    )
  ),
    'citizenship_sold', (
    with x as (
      select case when b.cit is null or regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'უცნობი' when lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'უცნობი' else coalesce((select a.lbl from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))), 'სხვა') end as label, case when b.cit is null or regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'unknown' when lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'unknown' when exists (select 1 from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))) then 'country' else 'unmatched' end as kind, (regexp_replace(btrim(b.cit, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') <> '') as filled, b.is_sold
      from base b
      where b.sold_status
    ),
    g as (
      select x.label, x.kind, count(*)::int as cnt, count(*) filter (where x.is_sold)::int as sold
      from x group by x.label, x.kind
    )
    select jsonb_build_object(
      'total', (select count(*) from x),
      'filled', (select count(*) from x where x.filled),
      'mapped', (select count(*) from x where x.kind = 'country'),
      'unknown', (select count(*) from x where x.kind = 'unknown'),
      'unmatched', (select count(*) from x where x.kind = 'unmatched'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('label', g.label, 'kind', g.kind, 'count', g.cnt, 'sold', g.sold)
                         order by case g.kind when 'country' then 0 when 'unmatched' then 1 else 2 end,
                                  g.cnt desc, g.label collate "ka-x-icu", g.label collate "C")
        from g), '[]'::jsonb)
    )
  ),
    'country_sold', (
    with x as (
      select case when b.ctry is null or regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'უცნობი' when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') ~ '^[0-9]+$' then coalesce((select e.lbl from (values ('538', 'საქართველო'), ('539', 'აზერბაიჯანი'), ('540', 'რუსეთი'), ('541', 'სომხეთი'), ('542', 'ყაზახეთი'), ('543', 'ირანი'), ('544', 'ისრაელი'), ('545', 'დიდი ბრიტანეთი'), ('546', 'ჩინეთი'), ('547', 'უკრაინა'), ('548', 'იაპონია'), ('549', 'შუა აღმოსავლეთის ქვეყნები'), ('550', 'ინდოეთი'), ('551', 'გერმანია'), ('552', 'ნიდერლანდები'), ('553', 'საფრანგეთი'), ('554', 'ჩეხეთი'), ('555', 'პოლონეთი'), ('556', 'ესტონეთი'), ('557', 'ბელარუსია'), ('558', 'ლატვია'), ('559', 'იტალია'), ('560', 'საბერძნეთი'), ('561', 'აშშ'), ('562', 'კანადა'), ('563', 'ავსტრალია'), ('564', 'აფრიკის ქვეყნები'), ('565', 'სხვა'), ('609', 'თურქეთი'), ('617', 'ეგვიპტე')) e(id, lbl) where e.id = regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')), 'დაუმეპავი') else case when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') is null or regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'უცნობი' when lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'უცნობი' else coalesce((select a.lbl from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))), 'სხვა') end end as label, case when b.ctry is null or regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'unknown' when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') ~ '^[0-9]+$' then case when exists (select 1 from (values ('538', 'საქართველო'), ('539', 'აზერბაიჯანი'), ('540', 'რუსეთი'), ('541', 'სომხეთი'), ('542', 'ყაზახეთი'), ('543', 'ირანი'), ('544', 'ისრაელი'), ('545', 'დიდი ბრიტანეთი'), ('546', 'ჩინეთი'), ('547', 'უკრაინა'), ('548', 'იაპონია'), ('549', 'შუა აღმოსავლეთის ქვეყნები'), ('550', 'ინდოეთი'), ('551', 'გერმანია'), ('552', 'ნიდერლანდები'), ('553', 'საფრანგეთი'), ('554', 'ჩეხეთი'), ('555', 'პოლონეთი'), ('556', 'ესტონეთი'), ('557', 'ბელარუსია'), ('558', 'ლატვია'), ('559', 'იტალია'), ('560', 'საბერძნეთი'), ('561', 'აშშ'), ('562', 'კანადა'), ('563', 'ავსტრალია'), ('564', 'აფრიკის ქვეყნები'), ('565', 'სხვა'), ('609', 'თურქეთი'), ('617', 'ეგვიპტე')) e(id, lbl) where e.id = regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) then 'country' else 'unmatched' end else case when regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') is null or regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') = '' then 'unknown' when lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')) in ('.', 'g', 'jhv', 'ჰგ', 'დასადსასდ') then 'unknown' when exists (select 1 from (values ('საქართველო', 'საქართველო'), ('საქართველოს', 'საქართველო'), ('საქართველი', 'საქართველო'), ('საქართგველო', 'საქართველო'), ('საქართელლო', 'საქართველო'), ('საქართელო', 'საქართველო'), ('საქ', 'საქართველო'), ('georgia', 'საქართველო'), ('ქართველი', 'საქართველო'), ('ge', 'საქართველო'), ('geo', 'საქართველო'), ('israel', 'ისრაელი'), ('israeli', 'ისრაელი'), ('ისრაელი', 'ისრაელი'), ('state of israel', 'ისრაელი'), ('რუსეთი', 'რუსეთი'), ('russia', 'რუსეთი'), ('russian', 'რუსეთი'), ('russian (federation)', 'რუსეთი'), ('russian federation', 'რუსეთი'), ('რუსეთის ფედერაცია', 'რუსეთი'), ('azerbaijan', 'აზერბაიჯანი'), ('აზერბაიჯანი', 'აზერბაიჯანი'), ('republic of azerbaijan', 'აზერბაიჯანი'), ('usa', 'აშშ'), ('united states', 'აშშ'), ('united states of america', 'აშშ'), ('the united states of america', 'აშშ'), ('(the) united states of america', 'აშშ'), ('ამერიკის შეერთებული შტატები', 'აშშ'), ('აშშ', 'აშშ'), ('შეერთებული შტატები', 'აშშ'), ('უკრაინა', 'უკრაინა'), ('უკრაინი', 'უკრაინა'), ('ukraine', 'უკრაინა'), ('იტალიი', 'იტალია'), ('იტალია', 'იტალია'), ('italy', 'იტალია'), ('armenia', 'სომხეთი'), ('სომხეთი', 'სომხეთი'), ('republic of armenia', 'სომხეთი'), ('გერმანია', 'გერმანია'), ('germany', 'გერმანია'), ('deutsch', 'გერმანია'), ('deutschland', 'გერმანია'), ('deutsch(land)', 'გერმანია'), ('belarus', 'ბელარუსი'), ('ბელარუსი', 'ბელარუსი'), ('republic of belarus', 'ბელარუსი'), ('netherlads', 'ნიდერლანდები'), ('netherlands', 'ნიდერლანდები'), ('ლიტვა', 'ლიტვა'), ('ლიეტუვა', 'ლიტვა'), ('iran', 'ირანი'), ('ირანი', 'ირანი'), ('czech', 'ჩეხეთი'), ('czechia', 'ჩეხეთი'), ('czech republic', 'ჩეხეთი'), ('ჩეხეთი', 'ჩეხეთი'), ('bulgaria', 'ბულგარეთი'), ('ბულგარეთი', 'ბულგარეთი'), ('portugal', 'პორტუგალია'), ('პორტუგალია', 'პორტუგალია'), ('egypt', 'ეგვიპტე'), ('ეგვიპტე', 'ეგვიპტე'), ('kazakhstan', 'ყაზახეთი'), ('ყაზახეთი', 'ყაზახეთი'), ('turkey', 'თურქეთი'), ('თურქეთი', 'თურქეთი'), ('india', 'ინდოეთი'), ('ინდოეთი', 'ინდოეთი'), ('france', 'საფრანგეთი'), ('საფრანგეთი', 'საფრანგეთი'), ('australia', 'ავსტრალია'), ('ავსტრალია', 'ავსტრალია'), ('კანადა', 'კანადა'), ('turkmenistan', 'თურქმენეთი'), ('switzerland', 'შვეიცარია'), ('sweden', 'შვედეთი'), ('the kyrgyz republic', 'ყირგიზეთი')) a(al, lbl) where a.al = lower(regexp_replace(btrim(regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))) then 'country' else 'unmatched' end end as kind, (regexp_replace(btrim(b.ctry, E' \t\n\r\x0B\f\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'), E'[ \t\n\r\x0B\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g') <> '') as filled, b.is_sold
      from base b
      where b.sold_status
    ),
    g as (
      select x.label, x.kind, count(*)::int as cnt, count(*) filter (where x.is_sold)::int as sold
      from x group by x.label, x.kind
    )
    select jsonb_build_object(
      'total', (select count(*) from x),
      'filled', (select count(*) from x where x.filled),
      'mapped', (select count(*) from x where x.kind = 'country'),
      'unknown', (select count(*) from x where x.kind = 'unknown'),
      'unmatched', (select count(*) from x where x.kind = 'unmatched'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('label', g.label, 'kind', g.kind, 'count', g.cnt, 'sold', g.sold)
                         order by case g.kind when 'country' then 0 when 'unmatched' then 1 else 2 end,
                                  g.cnt desc, g.label collate "ka-x-icu", g.label collate "C")
        from g), '[]'::jsonb)
    )
  )
  ) into v_out;
  return v_out;
end
$function$;

revoke all on function public.marketing_deal_attribution(date, date, text) from public, anon;
grant execute on function public.marketing_deal_attribution(date, date, text) to authenticated, service_role;

revoke all on function public.marketing_demographics(date, date, text) from public, anon;
grant execute on function public.marketing_demographics(date, date, text) to authenticated, service_role;
