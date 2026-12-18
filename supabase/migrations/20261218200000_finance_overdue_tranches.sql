-- Finance: "ვადაგადაცილებული პირველი ტრანშები" (GD 18.12.2026, sample PDF of 14.12.2026).
-- Source: Bitrix24 list 18 "განვადება" (each deal's payment schedule), read only by bitrix-sync; only the plan types
-- that can form the first tranche are synced: პირველადი შენატანი, პირველი გადახდა, რესტრუქტურიზაცია, 1.
-- Paid = all payments of the deal in list 19 (bx_payments, refunds excluded) up to the report date.
--
-- First tranche of a deal:
--   * rows "პირველადი შენატანი" / "პირველი გადახდა" if the deal has any;
--   * otherwise "რესტრუქტურიზაცია" rows + installment "1" (e.g. 92110: 1,000.27 + 1,168.10 = 2,168.37);
--   * otherwise installment "1".
--   Due date = latest date of those rows, payable = their sum (USD rows only).
-- In the report: due in 2026 and before the report date, deal in pipeline 0 at one of the 4 sale stages
-- (UC_JZUOYF, UC_TDFF5K, UC_41XZPE, WON), debt = payable - paid > 1 USD.
--
-- Additive only: table public.bx_tranches (RLS, no direct access) and RPC public.finance_overdue_tranches(p_as_of),
-- gated by has_module('finance') + has_report('finance_overdue_tranches') + project scope; client name only with
-- can_view_pii(). Nobody gets the new report key automatically (admins see it by role).
-- Rollback: supabase/rollback/20261218200000_rollback.sql

create table if not exists public.bx_tranches (
  id          bigint primary key,            -- list 18 element ID
  deal_id     bigint,                        -- PROPERTY_122 Deal (or PROPERTY_127 CONTRACT_ID)
  due_date    date,                          -- PROPERTY_125 თარიღი
  amount      numeric(16,2),                 -- PROPERTY_132 თანხა (money) / PROPERTY_124
  currency    text,                          -- from PROPERTY_132 ("2750|USD"); null = USD
  plan_type   text,                          -- PROPERTY_128 PLAN TYPE
  synced_at   timestamptz not null default now()
);

create index if not exists bx_tranches_deal_idx on public.bx_tranches (deal_id);

alter table public.bx_tranches enable row level security;
revoke all on table public.bx_tranches from anon, authenticated;

create or replace function public.finance_overdue_tranches(p_as_of date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_as_of date := coalesce(p_as_of, (now() at time zone 'Asia/Tbilisi')::date);
  v_all boolean;
  v_pii boolean;
begin
  if not ((select public.has_module('finance')) and (select public.has_report('finance_overdue_tranches'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  v_all := (select public.sees_all_projects());
  v_pii := (select public.can_view_pii());

  return jsonb_build_object(
    'as_of', v_as_of,
    'synced_at', (select max(t.synced_at) from public.bx_tranches t),
    'rows', coalesce((
      with t as (
        select deal_id, due_date, amount, plan_type
        from public.bx_tranches
        where deal_id is not null and due_date is not null and amount is not null
          and coalesce(upper(currency), 'USD') = 'USD'
      ),
      kind as (
        select deal_id,
               bool_or(plan_type in ('პირველადი შენატანი', 'პირველი გადახდა')) as has_init,
               bool_or(plan_type = 'რესტრუქტურიზაცია') as has_restr
        from t group by deal_id
      ),
      ft as (
        select t.deal_id, max(t.due_date) as due_date, sum(t.amount) as payable
        from t join kind k using (deal_id)
        where (k.has_init and t.plan_type in ('პირველადი შენატანი', 'პირველი გადახდა'))
           or (not k.has_init and k.has_restr and t.plan_type in ('რესტრუქტურიზაცია', '1'))
           or (not k.has_init and not k.has_restr and t.plan_type = '1')
        group by t.deal_id
      ),
      paid as (
        select coalesce(p.deal_id, p.deal_id_alt) as deal_id, sum(p.amount_usd) as paid, max(p.pay_date) as last_pay
        from public.bx_payments p
        where not p.is_refund and p.pay_date <= v_as_of and coalesce(p.deal_id, p.deal_id_alt) is not null
        group by 1
      ),
      r as (
        select ft.deal_id, ft.due_date, ft.payable, coalesce(pd.paid, 0) as paid, pd.last_pay, d.project_raw, d.apartment_no,
               d.assigned_name, d.contact_name,
               (select dp.product_name from public.deal_products dp where dp.deal_id = ft.deal_id order by dp.row_id limit 1) as building
        from ft
        join public.deals d on d.id = ft.deal_id
        left join paid pd on pd.deal_id = ft.deal_id
        where ft.due_date >= date '2026-01-01' and ft.due_date < v_as_of
          and d.category_id = 0 and d.stage_id in ('UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON')
          and ft.payable - coalesce(pd.paid, 0) > 1
          and (v_all or public.project_allowed(d.project_raw))
      )
      select jsonb_agg(jsonb_build_array(
               r.deal_id, r.project_raw, r.building, r.apartment_no, case when v_pii then r.contact_name end, r.assigned_name,
               r.due_date, r.payable, round(r.paid, 2), r.last_pay
             ) order by r.due_date, r.deal_id)
      from r
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.finance_overdue_tranches(date) from public, anon;
grant execute on function public.finance_overdue_tranches(date) to authenticated, service_role;
