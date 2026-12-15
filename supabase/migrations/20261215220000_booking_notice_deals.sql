-- Audit leftover (GD 15.12.2026): the notification bell gets its own small RPC.
-- Before: the bell loaded the whole Sales dataset (every deal, all stage history, products, tasks) just to find
-- active bookings older than 7 days. After: one call returns only the active booked deals of pipeline 0
-- (stages UC_5MVO1H / UC_CJOUU6 / UC_VBOXJO), their pipeline-0 stage history and the pipeline-0 stage names.
-- The 7-day SLA rule itself stays in TypeScript (bookingFacts / buildBookingRows), so the bell and the
-- "ჯავშანი / SLA" tab keep one rule. No client name is returned (the bell never shows one).
-- Gate: has_module('sales') and has_report('booking_sla'); project scope per deal.
-- Rollback: supabase/rollback/20261215220000_rollback.sql

create or replace function public.booking_notice_deals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_all boolean;
  v_out jsonb;
begin
  if not ((select public.has_module('sales')) and (select public.has_report('booking_sla'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  v_all := (select public.sees_all_projects());

  with d as materialized (
    select x.id, x.category_id, x.stage_id, x.booked_at, x.booking_comment, x.date_modify, x.project_raw,
           x.floor, x.apartment_no, x.assigned_name, x.reservation_deadline
    from public.deals x
    where x.category_id = 0
      and x.stage_id in ('UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO')
      and (v_all or public.project_allowed(x.project_raw))
  )
  select jsonb_build_object(
    'deals', coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from d), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('deal_id', h.deal_id, 'stage_id', h.stage_id, 'category_id', h.category_id,
                                          'created_time', h.created_time) order by h.id)
      from public.deal_stage_history h
      where h.deal_id in (select d.id from d) and coalesce(h.category_id, 0) = 0
    ), '[]'::jsonb),
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'semantics', s.semantics, 'category_id', s.category_id))
      from public.bx_stages s where s.category_id = 0
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $fn$;

revoke all on function public.booking_notice_deals() from public, anon;
grant execute on function public.booking_notice_deals() to authenticated, service_role;
