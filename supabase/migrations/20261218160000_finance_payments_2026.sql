-- Finance: "ჩარიცხვები 2026: დილი დანიშნულებაში" (GD 18.12.2026).
-- Source: Bitrix24 list 19 "ჩარიცხვები" (IBLOCK_TYPE_ID lists, IBLOCK_ID 19), read only by bitrix-sync
-- (webhook #29 got the lists scope on 18.12.2026). Nothing is written back to Bitrix.
--
-- Additive only:
--   * public.bx_payments — one row per list element of the synced year. Only the fields the report needs.
--     Personal number (PROPERTY_214) and date of birth (PROPERTY_213) are NOT stored.
--   * public.finance_payments_report(p_year) — needs has_module('finance') AND has_report('finance_payments'),
--     plus the usual project scope. Admin / super admin pass as before. Payer name only with can_view_pii().
--   * modules.finance enabled = true. Nobody gets the new report key automatically: it is turned on per user
--     in Users (admins see it by role).
-- Classification A/B/C is done in the browser (src/lib/financePayments.ts), so rule changes need no resync.
-- Rollback: supabase/rollback/20261218160000_rollback.sql

create table if not exists public.bx_payments (
  id               bigint primary key,           -- list element ID
  pay_date         date,                         -- PROPERTY_133 თარიღი
  amount_usd       numeric(16,2),                -- PROPERTY_143 თანხა (USD, "123.45" or "123.45|USD")
  amount_gel       numeric(16,2),                -- PROPERTY_161 თანხა (GEL)
  outflow          numeric(16,2),                -- PROPERTY_135 თანხის გასვლა
  purpose          text,                         -- PROPERTY_137 დანიშნულება
  payer            text,                         -- PROPERTY_212 გვარი (+ PROPERTY_215 სახელი)
  deal_id          bigint,                       -- PROPERTY_140 ხელშეკრულება (CRM deal link)
  deal_id_alt      bigint,                       -- PROPERTY_141 deal_ID
  bank_payment_id  text,                         -- PROPERTY_313
  bank_type        text,                         -- PROPERTY_460 BOG / TBC
  is_refund        boolean not null default false, -- PROPERTY_514 უკუგატარება = Yes
  project          text,                         -- PROPERTY_459
  op_type          text,                         -- PROPERTY_139 ოპერაციის ტიპი
  entry_source     text,                         -- PROPERTY_540 ავტომატური / ხელით
  synced_at        timestamptz not null default now()
);

create index if not exists bx_payments_pay_date_idx on public.bx_payments (pay_date);

alter table public.bx_payments enable row level security;
revoke all on table public.bx_payments from anon, authenticated;

create or replace function public.finance_payments_report(p_year integer default 2026)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_all boolean;
  v_pii boolean;
  v_from date;
  v_to date;
begin
  if not ((select public.has_module('finance')) and (select public.has_report('finance_payments'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2020 or p_year > 2100 then
    raise exception 'არასწორი წელი' using errcode = '22023';
  end if;
  v_all := (select public.sees_all_projects());
  v_pii := (select public.can_view_pii());
  v_from := make_date(p_year, 1, 1);
  v_to := make_date(p_year, 12, 31);

  return jsonb_build_object(
    'year', p_year,
    'synced_at', (select max(p.synced_at) from public.bx_payments p),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_array(
               p.id, p.pay_date, p.amount_usd, p.amount_gel, p.purpose, case when v_pii then p.payer when p.payer ~* '^test\y' then 'test' end,
               p.deal_id, p.deal_id_alt, p.bank_payment_id, p.bank_type, p.is_refund, p.outflow
             ) order by p.pay_date, p.id)
      from public.bx_payments p
      where p.pay_date between v_from and v_to
        and (v_all or public.project_allowed(p.project))
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.finance_payments_report(integer) from public, anon;
grant execute on function public.finance_payments_report(integer) to authenticated, service_role;

update public.modules
set enabled = true
where key = 'finance';
