-- Rollback for migrations/20261215210000_web_2027_banner_digital.sql
-- Not a migration: run by hand in the Supabase SQL editor. Restores the definitions from
-- 20261213111401 / 20261214090000 and removes the one source_groups key.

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
      'CALLBACK'              -- უკუკავშირი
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
      'WEBFORM', '18', '5', 'UC_H7GWVQ', 'WEB_3D_TOUR', '20', '22', '17', '9', '10', '6', 'CALLBACK'
    ) then 'website'
    when p_source_id = 'CALL' then 'phone'
    when p_source_id in ('1', '7') then 'offline'
    else public.marketing_classify_platform(p_source_name)
  end
$fn$;
revoke all on function public.marketing_source_channel(text, text, text) from public, anon, authenticated;

update public.app_settings set value = value - 'Web - 2027 Banner', updated_at = now() where key = 'source_groups';
