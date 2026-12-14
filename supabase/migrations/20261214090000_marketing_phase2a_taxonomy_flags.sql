-- Marketing Phase 2a — არხის ტაქსონომია და სტატუსის ფლაგები.
-- ადიტიური. ტრანზაქციის ბრძანებას არ შეიცავს — BEGIN … ROLLBACK-ში შრება.
-- digital_sales_* ფუნქციებს არ ცვლის. Digital Sales-ის is_junk waitlist-ს კვლავ junk-ად ითვლის.
--
-- ნოემბერი 2026 acceptance (created 2026-11-01..30 / contract იმავე თვე):
--   created 2290 / booked 420 / sold cohort 258 / sold contract 324 / is_lost 1688.
--   is_lost იყო 1701; waitlist 13 გამოვიდა (1688). is_sold 258 უცვლელია.
--   contract: lost 47, waitlist 0, cancelled 2, sold 324.
--   არხის რიგების ჯამი ამ ტოტალებს უდრის. «მათ შორის უკუკავშირი» ჯამში არ ემატება.
-- Lead→Sold მხოლოდ კოჰორტაა (258/2290). contract sold 324 ლიდებზე არ იყოფა.

-- ---------------------------------------------------------------------
-- ბლობის კლასიფიკაცია. `ვებ` აღარ ემთხვევა `გაყიდვების`-ს (გა-ყიდ-ვებ-ის).
-- RC_GENERATOR («გაყიდვების გენერატორი») ამ რეგექსით website-ში აღარ ვარდება.
-- POSIX \m ქართულ ასოებზე ლოკალზეა დამოკიდებული, ამიტომ საზღვარი აშკარაა:
-- `ვებ` მხოლოდ სიტყვის თავში (სტრიქონის დასაწყისი ან არაქართული სიმბოლო).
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
    when lower(p_blob) ~ '(website|webform|\mweb\M|საიტ|\mdirect\M|respond|linkedin|jivo|ონლაინ მედია)' then 'website'
    when p_blob ~ '(^|[^ა-ჰ])ვებ($|[^ა-ჰ])' or p_blob ~ 'ვებ-გვერდი|ვებგვერდი|ვებსაიტ' then 'website'
    else 'other'
  end
$fn$;

revoke all on function public.marketing_classify_platform(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- წყარო → არხი. ერთი CASE. თითო გარიგებას ერთი არხი აქვს.
--   14 Solo            → solo (არა offline, არა digital). is_excluded ცალკეა და არხის ჯამს არ ჭრის.
--                        ნოე: solo 3/1/0/3 (ლიდი/ჯავშანი/კოჰორტა/ხელშეკრულება; ერთი ჯავშანი 2026-11-27).
--                        offline 138/89/61/61. ლიდი იყო 141. ჯამი უცვლელია.
--   CALLBACK           → website (UI-ში ქვედა რიგი «მათ შორის უკუკავშირი», ჯამში არ ემატება)
--   21                 → whatsapp
--   UC_HCPVXX / STORE  → existing_client
--   type_id REPEAT_SALE → existing_client (deals.type_id; source 14/21/broker/messenger წინ დგას)
--   15 / UC_28GHC5     → broker (referral-იდან გამოდის)
--   RC_GENERATOR       → messenger
-- meta_uf / google_click / utm პრიორიტეტი RPC-ში ამ ფუნქციამდე რჩება.
-- ---------------------------------------------------------------------
create or replace function public.marketing_source_channel(
  p_source_id text,
  p_source_name text,
  p_type_id text
)
returns text
language sql
immutable
set search_path = public
as $fn$
  select case
    when p_source_id = '14' then 'solo'
    when p_source_id = '21' then 'whatsapp'
    when p_source_id in ('15', 'UC_28GHC5') then 'broker'
    when p_source_id = 'RC_GENERATOR' then 'messenger'
    when upper(btrim(coalesce(p_type_id, ''))) = 'REPEAT_SALE'
      or p_source_id in ('UC_HCPVXX', 'STORE') then 'existing_client'
    when p_source_id in ('UC_M0XL7H', '23', 'UC_N44GW4', '2|FBINSTAGRAMDIRECT') then 'meta'
    when p_source_id in (
      'WEBFORM', '18', '5', 'UC_H7GWVQ', 'WEB_3D_TOUR', '20', '22', '17', '9', '10', '6', 'CALLBACK'
    ) then 'website'
    when p_source_id = 'CALL' then 'phone'
    when p_source_id in ('1', '7') then 'offline'
    else public.marketing_classify_platform(p_source_name)
  end
$fn$;

revoke all on function public.marketing_source_channel(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ატრიბუცია. დაბრუნების ტიპი იცვლება (ხუთი ბული), ამიტომ DROP + CREATE.
-- იგივე SECURITY DEFINER, search_path, გეითი, REVOKE/GRANT.
-- ახალი სვეტები ძველებს არ ცვლის:
--   is_waitlist  — აშკარა ეტაპების სია ან სახელი; grp='waitlist' მარტო საკმარისი არ არის.
--                  28 და 45 grp='lead'-ია, სახელით waitlist-ია. is_lost-იდან გამოდის.
--   is_cancelled — მიმდინარე ეტაპი 30, 31, 19. არც is_lost, არც is_sold.
--   is_trash     — ეტაპი 21. კვლავ is_lost-შია (ადიტიური ფლაგი).
--   is_digital   — digital_sales_class_source = 'digital'. არხს არ ცვლის.
--   is_excluded  — მხოლოდ nullif(btrim(source_id),'') = '14' (Solo).
--                  Digital Sales-ის excluded (7, CALL/1 + Solo/გარე რეკლამა) აქ არ შედის.
--                  ნოე created: 3. სულ (all-time): 25. არხი solo-ა, არა offline და არა digital.
-- LOSE («კარგი ლიდი», semantics=failure) რჩება is_lost-ში.
-- ---------------------------------------------------------------------
drop function if exists public.marketing_deal_attribution(date, date, text);
drop function if exists public.marketing_deal_attribution(date, date);

create function public.marketing_deal_attribution(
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
  is_waitlist boolean,
  is_cancelled boolean,
  is_trash boolean,
  is_digital boolean,
  is_excluded boolean,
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
