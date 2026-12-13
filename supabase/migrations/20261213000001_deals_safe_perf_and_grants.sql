-- deals_safe: keyset გვერდი + უფლებების გამკაცრება.
--
-- ცოცხალი EXPLAIN ANALYZE: public.deals_safe-ს security_barrier = true აქვს,
-- ამიტომ Postgres ORDER BY id LIMIT 1000-ს deals_pkey-მდე არ ჩაატარებს.
-- ყოველი გვერდი 23 389 სტრიქონს სკანავს, PII CASE-ს ითვლის და სორტავს (~2.9წმ).
-- 10 პარალელური მოთხოვნა 8 წამის statement_timeout-ს (57014) ცდება.
--
-- deals_safe_page / deals_safe_stamp კითხულობენ public.deals-ს (ბარიერის გარეთ),
-- ფილტრს და PII ნიღაბს თვითონ სვამენ, და ლიმიტს ინდექსზე აჩერებენ.
-- სვეტების სია და რიგი ემთხვევა 20261212120000_booking_sla.sql-ის deals_safe-ს.

create or replace view public.deals_safe as
select
  d.id,
  case when (select public.can_view_pii()) then d.title else public.mask_person_name(d.title) end as title,
  d.category_id, d.stage_id, d.type_id, d.source_id, d.source_name,
  d.channel, d.project_raw, d.block, d.floor, d.apartment_no, d.apt_type,
  d.area, d.price_sqm, d.total_price, d.amount, d.currency,
  d.assigned_by_id, d.assigned_name, d.contact_id,
  case when (select public.can_view_pii()) then d.contact_name else public.mask_person_name(d.contact_name) end as contact_name,
  case when (select public.can_view_pii()) then d.comments else public.mask_person_name(d.comments) end as comments,
  d.utm_source, d.utm_campaign,
  d.date_create, d.date_modify, d.closedate, d.closed,
  d.contract_date, d.contract_cancel_date,
  case when (select public.can_view_pii()) then d.personal_id else public.mask_personal_id(d.personal_id) end as personal_id,
  d.info_channel, d.commission, d.cancel_commission, d.cancel_penalty, d.cancel_type,
  d.changed_deal_id, d.change_type, d.change_date, d.product_type, d.deal_type,
  d.apartment, d.sq_m, d.price, d.synced_at,
  d.booked_at, d.reservation_deadline, d.booking_comment,
  d.booking_comment_by, d.booking_comment_at
from public.deals d
where (select public.has_module('sales'))
  and (
    (select public.sees_all_projects())
    or public.project_allowed(d.project_raw)
  );

alter view public.deals_safe set (security_barrier = true);

revoke all on public.deals_safe from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.deals_safe from public, anon, authenticated;
grant select on public.deals_safe to authenticated, service_role;

-- authenticated-ს deals-ზე ჩაწერა არ სჭირდება (სინქი service_role-ით მიდის).
revoke insert, update, delete, truncate, references, trigger on public.deals from anon, authenticated;

-- p_from/p_to ჩათვლითია. date სვეტები თბილისის კალენდარულ დღეს ადარებს.
-- ორივე null = მთელი პერიოდი. p_include_active_booked ღია ჯავშანს ფანჯარას გარეთაც ტოვებს
-- (UC_5MVO1H / UC_CJOUU6 / UC_VBOXJO, category 0) — SLA და ზარი ძველ გაჭედილ ჯავშანს ხედავს.
create or replace function public.deals_safe_page(
  p_after_id bigint default null,
  p_limit int default 1000,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_include_active_booked boolean default false
)
returns setof public.deals_safe
language sql
stable
security definer
set search_path = public
as $$
  select
    d.id,
    case when (select public.can_view_pii()) then d.title else public.mask_person_name(d.title) end as title,
    d.category_id, d.stage_id, d.type_id, d.source_id, d.source_name,
    d.channel, d.project_raw, d.block, d.floor, d.apartment_no, d.apt_type,
    d.area, d.price_sqm, d.total_price, d.amount, d.currency,
    d.assigned_by_id, d.assigned_name, d.contact_id,
    case when (select public.can_view_pii()) then d.contact_name else public.mask_person_name(d.contact_name) end as contact_name,
    case when (select public.can_view_pii()) then d.comments else public.mask_person_name(d.comments) end as comments,
    d.utm_source, d.utm_campaign,
    d.date_create, d.date_modify, d.closedate, d.closed,
    d.contract_date, d.contract_cancel_date,
    case when (select public.can_view_pii()) then d.personal_id else public.mask_personal_id(d.personal_id) end as personal_id,
    d.info_channel, d.commission, d.cancel_commission, d.cancel_penalty, d.cancel_type,
    d.changed_deal_id, d.change_type, d.change_date, d.product_type, d.deal_type,
    d.apartment, d.sq_m, d.price, d.synced_at,
    d.booked_at, d.reservation_deadline, d.booking_comment,
    d.booking_comment_by, d.booking_comment_at
  from public.deals d
  where (select public.has_module('sales'))
    and (
      (select public.sees_all_projects())
      or public.project_allowed(d.project_raw)
    )
    and (
      (p_from is null and p_to is null)
      or (
        (p_from is not null or p_to is not null)
        and (
          (
            d.date_create is not null
            and (p_from is null or d.date_create >= p_from)
            and (p_to is null or d.date_create <= p_to)
          )
          or (
            d.booked_at is not null
            and (p_from is null or d.booked_at >= p_from)
            and (p_to is null or d.booked_at <= p_to)
          )
          or (
            d.contract_date is not null
            and (p_from is null or d.contract_date >= (p_from at time zone 'Asia/Tbilisi')::date)
            and (p_to is null or d.contract_date <= (p_to at time zone 'Asia/Tbilisi')::date)
          )
          or (
            d.contract_cancel_date is not null
            and (p_from is null or d.contract_cancel_date >= (p_from at time zone 'Asia/Tbilisi')::date)
            and (p_to is null or d.contract_cancel_date <= (p_to at time zone 'Asia/Tbilisi')::date)
          )
          or (
            d.change_date is not null
            and (p_from is null or d.change_date >= (p_from at time zone 'Asia/Tbilisi')::date)
            and (p_to is null or d.change_date <= (p_to at time zone 'Asia/Tbilisi')::date)
          )
        )
      )
      or (
        coalesce(p_include_active_booked, false)
        and d.category_id = 0
        and d.stage_id in ('UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO')
      )
    )
    and (p_after_id is null or d.id > p_after_id)
  order by d.id asc
  limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
$$;

revoke all on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) to authenticated, service_role;

create or replace function public.deals_safe_stamp()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select max(d.synced_at)
  from public.deals d
  where (select public.has_module('sales'))
    and (
      (select public.sees_all_projects())
      or public.project_allowed(d.project_raw)
    );
$$;

revoke all on function public.deals_safe_stamp() from public, anon;
grant execute on function public.deals_safe_stamp() to authenticated, service_role;

comment on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) is
  'Keyset გვერდი public.deals-ზე. p_from/p_to ჩათვლითი ფანჯარაა (null, null = ყველა). ღია ჯავშანი ცალკე რჩება.';
comment on function public.deals_safe_stamp() is
  'ხილული გარიგებების max(synced_at). ქეშის შტამპი აღარ კითხულობს deals_safe ხედვას.';

-- can_read_deal კლიენტს არ სჭირდება. visible_deal_ids რჩება authenticated-ზე:
-- deal_products / deal_stage_history / deal_tasks RLS პოლიტიკა მას იძახებს.
-- PUBLIC-ის revoke ნაგულისხმევ EXECUTE-ს ყველას ართმევს, ამიტომ authenticated თავიდან ენიჭება.
revoke execute on function public.can_read_deal(bigint) from public, anon;
revoke execute on function public.visible_deal_ids() from public, anon;
grant execute on function public.visible_deal_ids() to authenticated;

-- rls_auto_enable ცოცხალ ბაზაშია (მიგრაციის გარეთ). authenticated-ს RPC-ით აღარ უნდა ეძახოს.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
