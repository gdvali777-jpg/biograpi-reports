-- IT & CRM: რეპორტი „ბინები: Bitrix24 ↔ საიტი“ (ფასების გადამოწმება, ნაბიჯი 2). GD 19.12.2026.
-- მონაცემი უკვე გროვდება (20261218230000_price_check_tables.sql, bitrix-sync „prices“, დღეში ერთხელ 22:00-ზე):
-- public.bx_catalog (Bitrix24-ის პროდუქტების კატალოგი) და public.site_apartments (biograpi.ge-ის ბინები).
-- ეს მიგრაცია მხოლოდ ამატებს ერთ წასაკითხ ფუნქციას. Bitrix24-ში და საიტზე არაფერი იწერება.
--
-- დაწყვილება: პროექტი + ბინის ნომერი; ჰისნიში ნომრები ბლოკებში მეორდება, ამიტომ ჰისნიში ბლოკიც (Bitrix „HISNI 1“ = საიტის „HISNI1“).
-- Bitrix-ში ერთ ბინას ხშირად რამდენიმე პროდუქტი აქვს (ძველი ფასების სიები). ვიღებთ ერთს: ჯერ სტატუსიანს, მერე ფართის ტიპიანს,
-- მერე უახლესს (დიდი ID). 19.12-ის მონაცემზე ეს ზუსტად ის პროდუქტია, რომელიც დილებშია მიბმული (2,787 შემთხვევა, საწინააღმდეგო 0).
-- შედარება: ფასი (≥ 1 USD), სტატუსი, ფართი (საერთო ფართი, ≥ 0.05 მ²) — ცარიელიც სხვაობაა;
-- სართული, კვ/მ ფასი (≥ 0.5), განლაგების სახელი, საძინებლები — მხოლოდ როცა ორივე მხარეს წერია.
-- Bitrix „NFS“ საიტზე „დაჯავშნილად“ ჩანს: ცალკე ჯგუფია („NFS“), სხვაობად არ ითვლება.
--
-- წვდომა: has_module('itcrm') + has_report('apartment_check'); პროექტები project_allowed()-ით. გასაღები არავის ეძლევა
-- ავტომატურად: ადმინები როლით ხედავენ, სხვებს „მომხმარებლებში“ ერთვება.
-- Rollback: supabase/rollback/20261219170000_rollback.sql

-- ტექსტის შედარებისთვის: პატარა ასოები, ყველა სახის ჰარის გარეშე (საიტზე ზოგ სახელს წინ უხილავი ჰარი აქვს).
create or replace function public.apt_check_norm(v text)
returns text
language sql
immutable
set search_path = public
as $$
  select lower(regexp_replace(coalesce(v, ''), '[[:space:]\u00a0\u200b-\u200f\u2028-\u202f\u2060-\u2064\ufeff]', '', 'g'));
$$;

create or replace function public.apartment_check_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_state jsonb;
  v_out jsonb;
begin
  if not ((select public.has_module('itcrm')) and (select public.has_report('apartment_check'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;

  select value into v_state from public.sync_state where key = 'price_check';

  with
  bx as (
    select b.*,
           btrim(b.apt_no) as no,
           case when b.project = 'HISNI' then upper(replace(coalesce(b.block, ''), ' ', '')) else '' end as nb
    from public.bx_catalog b
    where b.active
      and coalesce(b.unit_type, '') not in ('პარკინგი', 'კომერციული')
      and b.project in ('SAKENI', 'HISNI', 'CHANTANI', 'MATIANI', 'BARE', 'DAIRA', 'MOZAIKA', 'GARDANI', 'LIBRETTO')
      and nullif(btrim(b.apt_no), '') is not null
      and public.project_allowed(b.project)
  ),
  bx_pick as (
    select x.* from (
      select bx.*,
             row_number() over (partition by project, nb, no order by (status is not null) desc, (unit_type is not null) desc, id desc) as rn,
             count(*) over (partition by project, nb, no) as dups
      from bx
    ) x where x.rn = 1
  ),
  site as (
    select s.*,
           btrim(s.apt_no) as no,
           case when s.project_code = 'HISNI' then upper(replace(coalesce(s.block_code, ''), ' ', '')) else '' end as nb
    from public.site_apartments s
    where s.project_code is not null
      and nullif(btrim(s.apt_no), '') is not null
      and public.project_allowed(s.project_code)
  ),
  pair as (
    select coalesce(s.project_code, b.project) as project,
           coalesce(s.block_code, b.block) as block,
           coalesce(s.no, b.no) as apt_no,
           s.id as site_id, b.id as bx_id, coalesce(b.dups, 0)::int as bx_dups,
           s.price as site_price, b.price as bx_price,
           s.status as site_status, b.status as bx_status,
           s.area as site_area, b.area_total as bx_area,
           s.floor as site_floor, b.floor as bx_floor,
           s.ppm as site_ppm, b.ppm as bx_ppm,
           s.type_name as site_layout, b.name as bx_layout,
           s.bedrooms as site_bedrooms, b.bedrooms::int as bx_bedrooms,
           s.page_path
    from site s
    full join bx_pick b on b.project = s.project_code and b.no = s.no and b.nb = s.nb
  ),
  flagged as (
    select p.*,
           (p.bx_status = 'NFS' and p.site_status = 'დაჯავშნილი') as nfs,
           array_remove(array[
             case when p.site_id is not null and p.bx_id is not null
                   and ((p.site_price is null) <> (p.bx_price is null) or abs(p.site_price - p.bx_price) >= 1) then 'price' end,
             case when p.site_id is not null and p.bx_id is not null
                   and public.apt_check_norm(p.site_status) <> public.apt_check_norm(p.bx_status)
                   and not (p.bx_status = 'NFS' and p.site_status = 'დაჯავშნილი') then 'status' end,
             case when p.site_id is not null and p.bx_id is not null
                   and ((p.site_area is null) <> (p.bx_area is null) or abs(p.site_area - p.bx_area) >= 0.05) then 'area' end,
             case when public.apt_check_norm(p.site_floor) <> '' and public.apt_check_norm(p.bx_floor) <> ''
                   and public.apt_check_norm(p.site_floor) <> public.apt_check_norm(p.bx_floor) then 'floor' end,
             case when p.site_ppm is not null and p.bx_ppm is not null and abs(p.site_ppm - p.bx_ppm) >= 0.5 then 'ppm' end,
             case when public.apt_check_norm(p.site_layout) <> '' and public.apt_check_norm(p.bx_layout) <> ''
                   and public.apt_check_norm(p.site_layout) <> public.apt_check_norm(p.bx_layout) then 'layout' end,
             case when p.site_bedrooms is not null and p.bx_bedrooms is not null and p.site_bedrooms <> p.bx_bedrooms then 'bedrooms' end
           ], null) as diffs
    from pair p
  ),
  kinded as (
    select f.*,
           case when f.bx_id is null then 'only_site'
                when f.site_id is null then 'only_bx'
                when cardinality(f.diffs) > 0 then 'diff'
                when f.nfs then 'nfs'
                else 'ok' end as kind
    from flagged f
  )
  select jsonb_build_object(
    'synced_at', v_state->>'done_at',
    'error', v_state->>'error',
    'source_rows', coalesce(v_state->'rows', '{}'::jsonb),
    'totals', jsonb_build_object(
      'site', (select count(*) from kinded where site_id is not null),
      'bitrix', (select count(*) from kinded where bx_id is not null),
      'matched', (select count(*) from kinded where site_id is not null and bx_id is not null),
      'ok', (select count(*) from kinded where kind = 'ok'),
      'diff', (select count(*) from kinded where kind = 'diff'),
      'only_site', (select count(*) from kinded where kind = 'only_site'),
      'only_bx', (select count(*) from kinded where kind = 'only_bx'),
      'nfs', (select count(*) from kinded where kind = 'nfs'),
      'bx_with_dups', (select count(*) from kinded where bx_dups > 1)
    ),
    'by_field', coalesce((select jsonb_object_agg(d, n) from (select d, count(*) n from kinded, unnest(diffs) d group by d) x), '{}'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', kind, 'project', project, 'block', block, 'apt_no', apt_no,
        'site_id', site_id, 'bx_id', bx_id, 'bx_dups', bx_dups, 'diffs', to_jsonb(diffs),
        'site_price', site_price, 'bx_price', bx_price, 'site_status', site_status, 'bx_status', bx_status,
        'site_area', site_area, 'bx_area', bx_area, 'site_floor', site_floor, 'bx_floor', bx_floor,
        'site_ppm', site_ppm, 'bx_ppm', bx_ppm, 'site_layout', site_layout, 'bx_layout', bx_layout,
        'site_bedrooms', site_bedrooms, 'bx_bedrooms', bx_bedrooms, 'page_path', page_path
      ) order by project, block, (case when apt_no ~ '^\d+$' then apt_no::bigint end), apt_no)
      from kinded where kind <> 'ok'
    ), '[]'::jsonb)
  ) into v_out;

  return v_out;
end;
$$;

revoke all on function public.apt_check_norm(text) from public, anon;
grant execute on function public.apt_check_norm(text) to authenticated, service_role;
revoke all on function public.apartment_check_report() from public, anon;
grant execute on function public.apartment_check_report() to authenticated, service_role;
