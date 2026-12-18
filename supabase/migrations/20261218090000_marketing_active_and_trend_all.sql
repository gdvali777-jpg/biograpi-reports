-- GD 18.12.2026. Two NEW read-only functions; no existing function, table or grant is changed.
-- 1) marketing_ever_active(p_from, p_to): ids of category-0 deals created (Tbilisi day) in the window
--    that ever reached "აქტიური მოლაპარაკება" (UC_71FU45) or a later stage (booked / contract stages),
--    from stage history or the current stage. Same gate and project scope as marketing_deal_attribution.
--    Used by the marketing campaign funnel's "აქტიური" column.
-- 2) digital_sales_monthly_kpis_all(p_from, p_to): the monthly D/F/H/J counts for ALL sources
--    (the existing digital_sales_monthly_kpis returns digital-only D/F/H). Same rows, gate and project
--    scope as digital_sales_monthly_kpis; reads the same frozen snapshots / live month.
-- Rollback: supabase/rollback/20261218090000_rollback.sql

create function public.marketing_ever_active(p_from date, p_to date)
returns table (deal_id bigint)
language plpgsql stable security definer set search_path to 'public'
as $fn$
begin
  if not (public.has_module('marketing') and public.has_report('marketing_analytics')) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  return query
    select d.id
    from public.deals d
    where d.category_id = 0
      and (public.sees_all_projects() or public.project_allowed(d.project_raw))
      and (p_from is null or (d.date_create at time zone 'Asia/Tbilisi')::date >= p_from)
      and (p_to is null or (d.date_create at time zone 'Asia/Tbilisi')::date <= p_to)
      and (
        coalesce(d.stage_id in ('UC_71FU45', 'UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO', 'UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON'), false)
        or d.booked_at is not null
        or exists (
          select 1 from public.deal_stage_history h
          where h.deal_id = d.id
            and coalesce(h.category_id, 0) = 0
            and h.stage_id in ('UC_71FU45', 'UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO', 'UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON')
        )
      );
end $fn$;

create function public.digital_sales_monthly_kpis_all(p_from date default '2026-01-01', p_to date default null)
returns table (month date, c_all int, d_a_all int, f_a_all int, h_a_all int, d_b_all int, f_b_all int, h_b_all int, j_all int)
language plpgsql stable security definer set search_path = public
as $fn$
declare m date;
begin
  if not (public.has_module('marketing') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
  for m in select generate_series(date_trunc('month', p_from)::date,
                                  date_trunc('month', coalesce(p_to, (now() at time zone 'Asia/Tbilisi')::date))::date,
                                  interval '1 month')::date loop
    return query
      select m,
             count(*) filter (where r.in_c)::int,
             count(*) filter (where r.in_d_a)::int,
             count(*) filter (where r.in_f_a)::int,
             count(*) filter (where r.in_h_a)::int,
             count(*) filter (where r.in_d_b)::int,
             count(*) filter (where r.in_f_b)::int,
             count(*) filter (where r.in_h_b)::int,
             count(*) filter (where r.in_j)::int
      from public.digital_sales_month_deals(m, false) r;
  end loop;
end $fn$;

revoke all on function public.marketing_ever_active(date, date) from public, anon;
revoke all on function public.digital_sales_monthly_kpis_all(date, date) from public, anon;
grant execute on function public.marketing_ever_active(date, date), public.digital_sales_monthly_kpis_all(date, date) to authenticated, service_role;
