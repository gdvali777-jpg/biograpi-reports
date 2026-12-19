-- სისწრაფე (19.12.2026): MOVED_TIME ცალკე სვეტად (deals.moved_time).
-- გაზომვა (19.12, SQL editor, Gaga-ს სახელით): deals_safe_page წლის ფანჯარაზე 24 გვერდი = 11.7 წმ, მთელი პერიოდი 12.9 წმ.
-- მიზეზი: ყოველ სტრიქონზე raw->>'MOVED_TIME' მთლიან raw jsonb-ს ხსნის (raw = 113 MB): 28 030 სტრიქონზე 18.1 წმ, raw-ის გარეშე 0.76 წმ.
-- ცვლილება: სვეტი + BEFORE ტრიგერი (sync ფუნქციის შეცვლა არ სჭირდება, როგორც contract_date-ს) + ერთჯერადი შევსება.
-- deals_safe / deals_safe_page იგივე სვეტებს აბრუნებს იგივე რიგით; მნიშვნელობა იგივეა, მხოლოდ სვეტიდან იკითხება.
-- Bitrix24-ში არაფერი იცვლება. Rollback: supabase/rollback/20261219100000_rollback.sql

alter table public.deals add column if not exists moved_time timestamptz;

create or replace function public.deals_set_moved_time() returns trigger
language plpgsql set search_path = public as $$
begin
  new.moved_time := case when new.raw is null then null else public.bx_timestamptz(new.raw->>'MOVED_TIME') end;
  return new;
end $$;

drop trigger if exists deals_moved_time on public.deals;
create trigger deals_moved_time before insert or update of raw on public.deals
  for each row execute function public.deals_set_moved_time();

-- ერთჯერადი შევსება (მხოლოდ ცარიელი სტრიქონები). raw არ იცვლება, ამიტომ ახალი `update of raw` ტრიგერი არ ეშვება;
-- deals_contract_dates ეშვება და იგივე მნიშვნელობებს წერს. წარმოებაში შევსება ცალკე, ბლოკებად გაეშვა ამ ფაილამდე,
-- რომ ALTER TABLE-ის ჩაკეტვა ერთი წუთი არ გაგრძელებულიყო; აქ დარჩენილი ცარიელები ივსება.
update public.deals
   set moved_time = public.bx_timestamptz(raw->>'MOVED_TIME')
 where moved_time is null
   and raw ? 'MOVED_TIME';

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
  d.booking_comment_by, d.booking_comment_at,
  d.moved_time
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
    d.booking_comment_by, d.booking_comment_at,
    d.moved_time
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
      or (
        coalesce(p_include_active_booked, false)
        and d.category_id = 0
        and d.stage_id = 'UC_JZUOYF'
      )
    )
    and (p_after_id is null or d.id > p_after_id)
  order by d.id asc
  limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
$$;

revoke all on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) to authenticated, service_role;

comment on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) is
  'Keyset გვერდი public.deals-ზე. p_from/p_to ჩათვლითი ფანჯარაა (null, null = ყველა). p_include_active_booked ღია ჯავშანს და UC_JZUOYF დახარვეზებულ ხელშეკრულებას ფანჯარას გარეთაც ტოვებს.';
