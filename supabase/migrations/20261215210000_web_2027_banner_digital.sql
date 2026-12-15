-- GD 15.12.2026: წყარო „Web - 2027 Banner“ (Bitrix source_id 24) დიჯიტალია.
-- 1) digital_sales_class_source: '24' → digital (Digital Sales, Marketing-ის is_digital / „ციფრული ლიდი“).
-- 2) marketing_source_channel: '24' → website (აქამდეც website იყო სახელით, ახლა id-ით).
-- 3) app_settings.source_groups: „Web - 2027 Banner“ → „ციფრული“ (Sales-ის წყაროების ჯგუფი), სხვა გასაღებები უცვლელია.
-- Rollback: supabase/rollback/20261215210000_rollback.sql

create or replace function public.digital_sales_class_source(p_source_id text, p_info_channel text)
returns text language sql immutable set search_path = public as $fn$
  select case
    when p_source_id in (
      'UC_M0XL7H',            -- Facebook Comment (FB Messages and comments)
      '23',                   -- Facebook Messenger
      'UC_N44GW4',            -- Facebook Lead (Fb leads)
      '2|FBINSTAGRAMDIRECT',  -- Instagram Direct (Insta)
      'WEBFORM',              -- CRM ფორმა: Website
      '18',                   -- Web (მიიღე ფასების ფორმა)
      '5',                    -- Web (საკონტაქტო)
      'UC_H7GWVQ',            -- Web (ბინის ჯავშანი)
      'WEB_3D_TOUR',          -- Website 3D Tour
      '21',                   -- WhatsApp
      '19',                   -- Whatsapp (web)
      '20',                   -- Website Chat Respond.io
      '22',                   -- ვებ-გამომწერი
      '17',                   -- საიტი – ჰისნი III
      -- GD 2026-12-13: მცირე ონლაინ არხები
      '9',                    -- Jivo
      '10',                   -- Web online meeting
      '9|PACT_WHATSAPP_CONNECTOR_69345', -- Pact.im (BIOGRAPI living via Pact.im)
      '6',                    -- Info mail
      'CALLBACK',             -- უკუკავშირი
      -- GD 2026-12-15: Web - 2027 Banner
      '24'                    -- Web - 2027 Banner
    ) then 'digital'
    when p_source_id in ('CALL','1') and p_info_channel in (
      'FB','Insta','ვებ-გვერდი','Website Chat Respond.io','Respond.io','ონლაინ მედია','ვებ-გამომწერი','Linkedin'
    ) then 'digital'
    when p_source_id in ('14','7')
      or (p_source_id in ('CALL','1') and p_info_channel in ('Solo გადმომისამართება','Solo','გარე რეკლამა'))
      then 'excluded'
    when coalesce(btrim(p_source_id), '') in ('', 'UNKNOWN') then 'unknown'
    else 'non_digital'
  end
$fn$;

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
      'WEBFORM', '18', '5', 'UC_H7GWVQ', 'WEB_3D_TOUR', '20', '22', '17', '9', '10', '6', 'CALLBACK', '24'
    ) then 'website'
    when p_source_id = 'CALL' then 'phone'
    when p_source_id in ('1', '7') then 'offline'
    else public.marketing_classify_platform(p_source_name)
  end
$fn$;

revoke all on function public.marketing_source_channel(text, text, text) from public, anon, authenticated;

update public.app_settings
   set value = value || jsonb_build_object('Web - 2027 Banner', 'ციფრული'),
       updated_at = now()
 where key = 'source_groups'
   and jsonb_typeof(value) = 'object';
