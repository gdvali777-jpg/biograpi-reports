-- Price check (ფასების გადამოწმება), step 2: report RPC + report key (GD 18.12.2026).
-- Pairs every available („თავისუფალი“) apartment on biograpi.ge with its Bitrix24 product, and every available
-- Bitrix apartment with its site unit, and returns both sides' values; the page marks each field OK / DIFF.
-- Match: same project code and apartment number; among several Bitrix products the apartment (not parking) wins,
-- then the same block (or an empty Bitrix block), then the same floor. Checked 18/18 against the site's own
-- apartment_id (= Bitrix product ID) on 18.12.2026.
-- Gates: has_module('finance') + has_report('finance_price_check') + project scope. No personal data.
-- Rollback: supabase/rollback/20261218240000_rollback.sql

create or replace function public.finance_price_check()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_all boolean;
begin
  if not ((select public.has_module('finance')) and (select public.has_report('finance_price_check'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  v_all := (select public.sees_all_projects());

  return jsonb_build_object(
    'synced_at', jsonb_build_object(
      'bitrix', (select max(synced_at) from public.bx_catalog),
      'site', (select max(synced_at) from public.site_apartments)
    ),
    'blocks', coalesce((
      select jsonb_object_agg(project_code, n)
      from (select project_code, count(distinct block_id) n from public.site_apartments where project_code is not null group by 1) b
    ), '{}'::jsonb),
    'rows', coalesce((
      with cand as (
        select s.id as sid, x.id as bid,
               (case when coalesce(x.unit_type, '') in ('ბინა', 'პენტჰაუსი') then 4 when x.unit_type = 'პარკინგი' then 0 else 2 end)
             + (case when upper(coalesce(x.block, '')) = upper(coalesce(s.block_code, '')) then 2 when x.block is null then 1 else 0 end)
             + (case when x.floor = s.floor then 1 else 0 end) as score
        from public.site_apartments s
        join public.bx_catalog x on x.project = s.project_code and x.apt_no = s.apt_no
      ),
      best_site as (            -- site unit → its Bitrix product
        select distinct on (sid) sid, bid from cand order by sid, score desc, bid
      ),
      best_bx as (              -- Bitrix product → its site unit
        select distinct on (bid) bid, sid from cand order by bid, score desc, sid
      ),
      pairs as (
        select s.id as sid, b.bid
        from public.site_apartments s left join best_site b on b.sid = s.id
        where s.status_id = 17
        union
        select bb.sid, x.id
        from public.bx_catalog x left join best_bx bb on bb.bid = x.id
        where x.status = 'თავისუფალი' and coalesce(x.unit_type, '') in ('ბინა', 'პენტჰაუსი')
      ),
      r as (
        select coalesce(s.project_code, x.project) as project, s.id as site_id, x.id as bx_id, s.page_path,
               coalesce(s.apt_no, x.apt_no) as apt_no, coalesce(x.name, s.type_name) as layout,
               s.status as s_status, x.status as b_status,
               s.block_code, x.block as b_block, s.floor, x.floor as b_floor,
               s.price, x.price as b_price, s.ppm, x.ppm as b_ppm, s.area, x.area_total as b_area,
               s.bedrooms, x.bedrooms as b_bedrooms, x.rooms as b_rooms
        from pairs p
        left join public.site_apartments s on s.id = p.sid
        left join public.bx_catalog x on x.id = p.bid
      )
      select jsonb_agg(jsonb_build_array(
               r.project, r.site_id, r.bx_id, r.page_path, r.apt_no, r.layout, r.s_status, r.b_status,
               r.block_code, r.b_block, r.floor, r.b_floor, r.price, r.b_price, r.ppm, r.b_ppm, r.area, r.b_area,
               r.bedrooms, r.b_bedrooms, r.b_rooms
             ) order by r.project, r.block_code, nullif(regexp_replace(r.apt_no, '\D', '', 'g'), '')::numeric nulls last, r.apt_no)
      from r
      where v_all or public.project_allowed(r.project)
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.finance_price_check() from public, anon;
grant execute on function public.finance_price_check() to authenticated, service_role;
