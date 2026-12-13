-- „დიჯიტალ გაყიდვები“ გადადის მარკეტინგის მოდულში (#/marketing/digital).
-- ადიტიური: ცხრილებს არ ცვლის. დაცული სუპერ ადმინის ტრიგერი არ იცვლება
-- (g.dvali@biograpi.ge უკვე იღებს marketing-საც და digital_sales-საც).
-- ფუნქციების სიგნატურა და პოლისის სახელები ემთხვევა
-- 20261213111401_digital_sales_snapshots.sql და 20261213120000_add_digital_sales_report_permission.sql.

-- ვისაც digital_sales უკვე აქვს და marketing არა, მოდულს ვამატებთ, რომ წვდომა არ დაკარგოს.
update public.profiles
set modules = array_append(coalesce(modules, '{}'), 'marketing')
where 'digital_sales' = any (coalesce(reports, '{}'))
  and not ('marketing' = any (coalesce(modules, '{}')));

drop policy if exists digital_sales_snapshots_read on public.digital_sales_snapshots;
drop policy if exists digital_sales_snapshot_deals_read on public.digital_sales_snapshot_deals;
drop policy if exists digital_sales_snapshot_deltas_read on public.digital_sales_snapshot_deltas;

create policy digital_sales_snapshots_read on public.digital_sales_snapshots
  for select to authenticated
  using ((select public.has_module('marketing')) and (select public.has_report('digital_sales')));

create policy digital_sales_snapshot_deals_read on public.digital_sales_snapshot_deals
  for select to authenticated
  using ((select public.has_module('marketing')) and (select public.has_report('digital_sales'))
         and ((select public.sees_all_projects()) or public.project_allowed(project_raw)));

create policy digital_sales_snapshot_deltas_read on public.digital_sales_snapshot_deltas
  for select to authenticated
  using ((select public.has_module('marketing')) and (select public.has_report('digital_sales'))
         and ((select public.sees_all_projects()) or public.project_allowed(project_raw)));

create or replace function public.digital_sales_refreeze(p_month date)
returns bigint language plpgsql security definer set search_path = public as $fn$
begin
  if not (public.is_admin() and public.has_module('marketing') and public.has_report('digital_sales')) then
    raise exception 'წვდომა აკრძალულია';
  end if;
  return public.digital_sales_build_snapshot(p_month, 'frozen', 'admin re-freeze', auth.uid());
end $fn$;

create or replace function public.digital_sales_set_delta_comment(p_delta_id bigint, p_comment text)
returns void language plpgsql security definer set search_path = public as $fn$
begin
  if not (public.has_module('marketing') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
  if not (
    public.is_admin()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.active
        and p.role in ('executive', 'department_head')
    )
  ) then
    raise exception 'წვდომა აკრძალულია';
  end if;
  update public.digital_sales_snapshot_deltas x
     set manual_comment = nullif(left(btrim(coalesce(p_comment, '')), 2000), ''),
         commented_by = auth.uid(), commented_at = now(), status = 'reviewed'
   where x.id = p_delta_id and public.project_allowed(x.project_raw);
  if not found then raise exception 'ჩანაწერი ვერ მოიძებნა'; end if;
end $fn$;

create or replace function public.digital_sales_month_deals(p_month date, p_live boolean default false)
returns table (
  data_source text, snapshot_id bigint, is_reconstructed boolean, cutoff_at timestamptz,
  deal_id bigint, project_raw text, source_id text, source_label text, info_channel text,
  class_source text, class_info text, stage_id_at_cutoff text, date_create timestamptz, contract_date date,
  t2 timestamptz, t3 timestamptz, t4 timestamptz, t5 timestamptz,
  in_c boolean, in_d_a boolean, in_f_a boolean, in_h_a boolean,
  in_d_b boolean, in_f_b boolean, in_h_b boolean, in_j boolean, is_junk boolean, junk_stage text
)
language plpgsql stable security definer set search_path = public as $fn$
declare s public.digital_sales_snapshots;
begin
  if not (public.has_module('marketing') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
  select * into s from public.digital_sales_snapshots x where x.month = date_trunc('month', p_month)::date and x.is_current;
  if found and not p_live then
    return query
      select 'snapshot'::text, s.id, s.is_reconstructed, s.cutoff_at,
             d.deal_id, d.project_raw, d.source_id, d.source_label, d.info_channel, d.class_source, d.class_info,
             d.stage_id_at_cutoff, d.date_create, d.contract_date, d.t2, d.t3, d.t4, d.t5,
             d.in_c, d.in_d_a, d.in_f_a, d.in_h_a, d.in_d_b, d.in_f_b, d.in_h_b, d.in_j, d.is_junk, d.junk_stage
      from public.digital_sales_snapshot_deals d
      where d.snapshot_id = s.id and (public.sees_all_projects() or public.project_allowed(d.project_raw));
  else
    return query
      select 'live'::text, null::bigint, false, now(),
             c.deal_id, c.project_raw, c.source_id, c.source_label, c.info_channel, c.class_source, c.class_info,
             c.stage_id_at_cutoff, c.date_create, c.contract_date, c.t2, c.t3, c.t4, c.t5,
             c.in_c, c.in_d_a, c.in_f_a, c.in_h_a, c.in_d_b, c.in_f_b, c.in_h_b, c.in_j, c.is_junk, c.junk_stage
      from public.digital_sales_compute(p_month, now()) c
      where public.sees_all_projects() or public.project_allowed(c.project_raw);
  end if;
end $fn$;

create or replace function public.digital_sales_monthly_kpis(p_from date default '2026-01-01', p_to date default null)
returns table (
  month date, data_source text, is_reconstructed boolean, delta_count int,
  c_total int, c_dig int, d_a_dig int, f_a_dig int, h_a_dig int,
  d_b_dig int, f_b_dig int, h_b_dig int, j_total int, j_dig int,
  h_a_total int, junk_dig int, trash_dig int
)
language plpgsql stable security definer set search_path = public as $fn$
declare m date;
begin
  if not (public.has_module('marketing') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
  for m in select generate_series(date_trunc('month', p_from)::date,
                                  date_trunc('month', coalesce(p_to, (now() at time zone 'Asia/Tbilisi')::date))::date,
                                  interval '1 month')::date loop
    return query
      select m, max(r.data_source), bool_or(r.is_reconstructed),
             (select count(*)::int from public.digital_sales_snapshot_deltas dl
               where dl.snapshot_id = max(r.snapshot_id) and (public.sees_all_projects() or public.project_allowed(dl.project_raw))),
             count(*) filter (where r.in_c)::int,
             count(*) filter (where r.in_c   and r.class_source = 'digital')::int,
             count(*) filter (where r.in_d_a and r.class_source = 'digital')::int,
             count(*) filter (where r.in_f_a and r.class_source = 'digital')::int,
             count(*) filter (where r.in_h_a and r.class_source = 'digital')::int,
             count(*) filter (where r.in_d_b and r.class_source = 'digital')::int,
             count(*) filter (where r.in_f_b and r.class_source = 'digital')::int,
             count(*) filter (where r.in_h_b and r.class_source = 'digital')::int,
             count(*) filter (where r.in_j)::int,
             count(*) filter (where r.in_j   and r.class_source = 'digital')::int,
             count(*) filter (where r.in_h_a)::int,
             count(*) filter (where r.in_c and r.is_junk and r.class_source = 'digital')::int,
             count(*) filter (where r.in_c and r.junk_stage = '21' and r.class_source = 'digital')::int
      from public.digital_sales_month_deals(m, false) r;
  end loop;
end $fn$;

revoke all on function public.digital_sales_refreeze(date) from public, anon;
revoke all on function public.digital_sales_set_delta_comment(bigint, text) from public, anon;
revoke all on function public.digital_sales_month_deals(date, boolean) from public, anon;
revoke all on function public.digital_sales_monthly_kpis(date, date) from public, anon;
grant execute on function public.digital_sales_refreeze(date), public.digital_sales_set_delta_comment(bigint, text),
  public.digital_sales_month_deals(date, boolean), public.digital_sales_monthly_kpis(date, date) to authenticated;
