-- Marketing: "Client 360 View" (GD 19.12.2026).
-- One row per deal in sales pipeline 0 that is now at one of the 4 sale stages
-- (UC_JZUOYF დახარვეზებული, UC_TDFF5K გადასამოწმებელი, UC_41XZPE გადამოწმებული/პირველი ტრანში, WON დასრულება).
-- The site groups the rows by contact (client) and shows them in several slices.
-- Deals without a contract date are returned too (flag in the site); the period filter uses the contract date.
--
-- Additive only: one new RPC public.marketing_client360(), gated by has_module('marketing') +
-- has_report('marketing_client360') + project scope. Client name, phone, e-mail, country, citizenship, gender and
-- employment only with can_view_pii(). Paid = list 19 payments on the deal (bx_payments keeps 2025-2026), refunds
-- excluded. Nobody gets the new report key automatically (admins see it by role). Reads only; nothing in Bitrix changes.
-- Rollback: supabase/rollback/20261219010000_rollback.sql

create or replace function public.marketing_client360()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_all boolean;
  v_pii boolean;
begin
  if not ((select public.has_module('marketing')) and (select public.has_report('marketing_client360'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  v_all := coalesce((select public.sees_all_projects()), false);
  v_pii := coalesce((select public.can_view_pii()), false);

  return jsonb_build_object(
    'pii', v_pii,
    'synced_at', (select max(d.synced_at) from public.deals d),
    'payments_synced_at', (select max(p.synced_at) from public.bx_payments p),
    'rows', coalesce((
      with sd as (
        select d.*
        from public.deals d
        where d.category_id = 0
          and d.stage_id in ('UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON')
          and (v_all or public.project_allowed(d.project_raw))
      ),
      paid as (
        select coalesce(p.deal_id, p.deal_id_alt) as deal_id,
               sum(p.amount_usd) as paid, max(p.pay_date) as last_pay, count(*) as n
        from public.bx_payments p
        where not p.is_refund and coalesce(p.deal_id, p.deal_id_alt) in (select id from sd)
        group by 1
      )
      select jsonb_agg(jsonb_build_array(
               sd.id,                                                                   -- 0 deal
               sd.contact_id,                                                           -- 1 contact
               case when v_pii then coalesce(nullif(btrim(c.name), ''), nullif(btrim(sd.contact_name), '')) end, -- 2
               case when v_pii then nullif(btrim(c.work_phone), '') end,                -- 3
               case when v_pii then nullif(btrim(c.work_email), '') end,                -- 4
               sd.stage_id,                                                             -- 5
               st.name,                                                                 -- 6
               sd.project_raw,                                                          -- 7
               (select dp.product_name from public.deal_products dp where dp.deal_id = sd.id order by dp.row_id limit 1), -- 8
               sd.block, sd.floor, sd.apartment_no, sd.apt_type, sd.area, sd.price_sqm, -- 9..14
               coalesce(sd.price, sd.total_price, sd.amount),                           -- 15
               (sd.date_create at time zone 'Asia/Tbilisi')::date,                      -- 16
               sd.contract_date,                                                        -- 17
               sd.assigned_name,                                                        -- 18
               nullif(btrim(sd.source_id), ''), nullif(btrim(sd.source_name), ''),      -- 19, 20
               nullif(btrim(sd.type_id), ''), nullif(btrim(sd.info_channel), ''),       -- 21, 22
               nullif(btrim(sd.utm_source), ''), nullif(btrim(sd.utm_medium), ''),      -- 23, 24
               nullif(btrim(sd.utm_campaign), ''),                                      -- 25
               nullif(btrim(sd.raw->>'UF_CRM_1785410122809'), ''),                      -- 26 Meta campaign name
               case when v_pii then public.bx_uf_text(sd.raw, 'UF_CRM_1686574329354') end, -- 27 country
               case when v_pii then nullif(btrim(sd.raw->>'UF_CRM_1690899426363'), '') end, -- 28 citizenship
               case when v_pii then public.bx_uf_text(sd.raw, 'UF_CRM_1686211436896') end, -- 29 gender
               case when v_pii then public.bx_uf_text(sd.raw, 'UF_CRM_1686318594349') end, -- 30 employment
               round(coalesce(pd.paid, 0), 2), pd.last_pay, coalesce(pd.n, 0)          -- 31..33
             ) order by sd.contract_date desc nulls last, sd.id desc)
      from sd
      left join public.bx_contacts c on c.id = sd.contact_id
      left join public.bx_stages st on st.id = sd.stage_id
      left join paid pd on pd.deal_id = sd.id
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.marketing_client360() from public, anon;
grant execute on function public.marketing_client360() to authenticated, service_role;
