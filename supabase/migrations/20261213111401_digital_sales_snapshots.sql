-- 20261213000004_digital_sales_snapshots.sql
-- PR A — „დიჯიტალ გაყიდვები“ (#/sales/digital): სნეპშოტების ფენა (DB only, additive).
--   * digital_sales_snapshots / digital_sales_snapshot_deals / digital_sales_snapshot_deltas
--   * Digital კლასიფიკაცია (BA §3 ჰიბრიდული წესი + GD-ის 6 მცირე ონლაინ არხი)
--   * KPI-ები BA §5.2: Mode A (კოჰორტა, „ოდესმე მიაღწია გაყინვამდე“), Mode B (თვის აქტივობა),
--     D = ≥UC_UP3XBX, F = ≥UC_71FU45, H = ≥ჯავშანი (skip-aware), J = contract_date თვეში + მხოლოდ 7–10.
--   * 2026 იან–ნოე რეკონსტრუქცია deal_stage_history-დან (source_type='reconstructed' → „აღდგენილი“)
--   * გაყინვა: (M+1)-08 00:00 Asia/Tbilisi (= (M+1)-07 20:00 UTC); pg_cron 20:15 UTC მე-7 რიცხვში + retry მე-8-ში
--   * post-close delta log ყოველდღე 22:30 Tbilisi (18:30 UTC), ავტო-კომენტარით
--   * RLS: has_module('sales') + has_report('digital_sales') + project_raw (sees_all_projects/project_allowed);
--     Super Admin g.dvali@biograpi.ge ყველა helper-ში email/role-ით გადის — ცვლილება არ სჭირდება.
-- არსებულ ცხრილებს / ფუნქციებს / cron job-ებს არ ეხება.

-- ============================================================ 1. კლასიფიკაცია
create or replace function public.digital_sales_class_source(p_source_id text, p_info_channel text)
returns text language sql immutable set search_path = public as $fn$
  select case
    when p_source_id in (
      'UC_M0XL7H',            -- Facebook Comment (FB Messages and comments)
      '23',                   -- Facebook Messenger
      'UC_N44GW4',            -- Facebook Lead (Fb leads)
      '2|FBINSTAGRAMDIRECT',  -- Instagram Direct (Insta)
      'WEBFORM',              -- CRM ფორმა: Website
      '18',                   -- Web (მიიღე ფასების ფორმა)
      '5',                    -- Web (საკონტაქტო)
      'UC_H7GWVQ',            -- Web (ბინის ჯავშანი)
      'WEB_3D_TOUR',          -- Website 3D Tour
      '21',                   -- WhatsApp
      '19',                   -- Whatsapp (web)
      '20',                   -- Website Chat Respond.io
      '22',                   -- ვებ-გამომწერი
      '17',                   -- საიტი – ჰისნი III
      -- GD 2026-12-13: მცირე ონლაინ არხები
      '9',                    -- Jivo
      '10',                   -- Web online meeting
      '9|PACT_WHATSAPP_CONNECTOR_69345', -- Pact.im (BIOGRAPI living via Pact.im)
      '6',                    -- Info mail
      'CALLBACK'              -- უკუკავშირი
    ) then 'digital'
    when p_source_id in ('CALL','1') and p_info_channel in (
      'FB','Insta','ვებ-გვერდი','Website Chat Respond.io','Respond.io','ონლაინ მედია','ვებ-გამომწერი','Linkedin'
    ) then 'digital'
    when p_source_id in ('14','7')
      or (p_source_id in ('CALL','1') and p_info_channel in ('Solo გადმომისამართება','Solo','გარე რეკლამა'))
      then 'excluded'
    when coalesce(btrim(p_source_id), '') in ('', 'UNKNOWN') then 'unknown'
    else 'non_digital'
  end
$fn$;

create or replace function public.digital_sales_class_info(p_info_channel text)
returns text language sql immutable set search_path = public as $fn$
  select case
    when p_info_channel in ('FB','Insta','ვებ-გვერდი','Website Chat Respond.io','Respond.io','ონლაინ მედია','ვებ-გამომწერი','Linkedin') then 'digital'
    when p_info_channel in ('Solo გადმომისამართება','Solo','გარე რეკლამა') then 'excluded'
    when p_info_channel is null or btrim(p_info_channel) = '' then 'unknown'
    else 'non_digital'
  end
$fn$;

create or replace function public.digital_sales_cutoff(p_month date)
returns timestamptz language sql immutable set search_path = public as $fn$
  -- (M+1)-08 00:00 Asia/Tbilisi — მე-7 რიცხვი სრულად შედის
  select ((date_trunc('month', p_month)::date + interval '1 month' + interval '7 days')::timestamp at time zone 'Asia/Tbilisi')
$fn$;

-- ============================================================ 2. გამოთვლა (გარიგების დონე)
-- p_cutoff: დახურული თვე = გაყინვის მომენტი; ღია თვე = now().
-- stage_at_cutoff = ბოლო ისტორიის ჩანაწერი < p_cutoff (ისტორიის გარეშე → მიმდინარე stage_id).
-- ატრიბუტები (source_id, info_channel, contract_date, price) — მიმდინარე მნიშვნელობები
-- (რეკონსტრუქციისას ისტორიული მნიშვნელობა არ არსებობს → „აღდგენილი“).
create or replace function public.digital_sales_compute(p_month date, p_cutoff timestamptz)
returns table (
  deal_id bigint, project_raw text, source_id text, source_label text, info_channel text,
  class_source text, class_info text, stage_id_at_cutoff text, current_stage_id text,
  date_create timestamptz, contract_date date,
  t2 timestamptz, t3 timestamptz, t4 timestamptz, t5 timestamptz,
  price numeric, amount numeric, currency text,
  in_c boolean, in_d_a boolean, in_f_a boolean, in_h_a boolean,
  in_d_b boolean, in_f_b boolean, in_h_b boolean, in_j boolean,
  is_junk boolean, junk_stage text
)
language sql stable set search_path = public as $fn$
  with b as (
    select (date_trunc('month', p_month)::date::timestamp at time zone 'Asia/Tbilisi') as ms,
           ((date_trunc('month', p_month)::date + interval '1 month')::timestamp at time zone 'Asia/Tbilisi') as me,
           date_trunc('month', p_month)::date as m0,
           (date_trunc('month', p_month)::date + interval '1 month' - interval '1 day')::date as m1,
           p_cutoff as co
  ),
  st(id, lvl) as (values ('NEW',1),('UC_UP3XBX',2),('UC_71FU45',3),
     ('UC_5MVO1H',4),('UC_CJOUU6',4),('UC_VBOXJO',4),
     ('UC_JZUOYF',5),('UC_TDFF5K',5),('UC_41XZPE',5),('WON',5)),
  hx as (
    select h.deal_id,
           min(h.created_time) filter (where st.lvl >= 2) as t2,
           min(h.created_time) filter (where st.lvl >= 3) as t3,
           min(h.created_time) filter (where st.lvl >= 4) as t4,
           min(h.created_time) filter (where st.lvl >= 5) as t5
    from public.deal_stage_history h join st on st.id = h.stage_id
    where h.category_id = 0
    group by h.deal_id
  ),
  cand as (
    select d.*, hx.t2, hx.t3, hx.t4, hx.t5, b.ms, b.me, b.m0, b.m1, b.co
    from public.deals d
    cross join b
    left join hx on hx.deal_id = d.id
    where d.category_id = 0
      and d.date_create < b.co
      and ( (d.date_create >= b.ms and d.date_create < b.me)
         or (hx.t2 >= b.ms and hx.t2 < b.me)
         or (hx.t3 >= b.ms and hx.t3 < b.me)
         or (hx.t4 >= b.ms and hx.t4 < b.me)
         or (d.contract_date between b.m0 and b.m1) )
  ),
  sc as (
    select distinct on (h.deal_id) h.deal_id, h.stage_id
    from public.deal_stage_history h
    join cand c on c.id = h.deal_id
    where h.created_time < c.co
    order by h.deal_id, h.created_time desc, h.id desc
  ),
  junk as (
    select s.id from public.bx_stages s
    where s.category_id = 0 and s.semantics in ('failure','apology') and s.id not in ('30','31','19')
  ),
  x as (
    select c.*,
           case when c.co >= now() then c.stage_id else coalesce(sc.stage_id, c.stage_id) end as stage_at
    from cand c left join sc on sc.deal_id = c.id
  )
  select x.id, x.project_raw, x.source_id,
         case when x.source_id = 'CALL' then 'ზარი [' || coalesce(x.info_channel, 'უცნობი') || ']'
              when x.source_id = '1'    then 'ვიზიტი ოფისში [' || coalesce(x.info_channel, 'უცნობი') || ']'
              else coalesce(bs.name, nullif(btrim(x.source_id), ''), 'UNKNOWN') end,
         x.info_channel,
         public.digital_sales_class_source(x.source_id, x.info_channel),
         public.digital_sales_class_info(x.info_channel),
         x.stage_at, x.stage_id, x.date_create, x.contract_date,
         x.t2, x.t3, x.t4, x.t5, x.price, x.amount, x.currency,
         coalesce(x.date_create >= x.ms and x.date_create < x.me, false),
         coalesce(x.date_create >= x.ms and x.date_create < x.me and x.t2 < x.co, false),
         coalesce(x.date_create >= x.ms and x.date_create < x.me and x.t3 < x.co, false),
         coalesce(x.date_create >= x.ms and x.date_create < x.me and x.t4 < x.co, false),
         coalesce(x.t2 >= x.ms and x.t2 < x.me, false),
         coalesce(x.t3 >= x.ms and x.t3 < x.me, false),
         coalesce(x.t4 >= x.ms and x.t4 < x.me, false),
         coalesce(x.contract_date between x.m0 and x.m1, false)
           and coalesce(x.stage_at in ('UC_JZUOYF','UC_TDFF5K','UC_41XZPE','WON'), false),
         coalesce(x.stage_at in (select id from junk), false),
         case when x.stage_at in (select id from junk) then x.stage_at end
  from x left join public.bx_sources bs on bs.id = x.source_id
$fn$;

-- ============================================================ 3. ცხრილები
create table if not exists public.digital_sales_snapshots (
  id               bigint generated always as identity primary key,
  month            date not null check (month = date_trunc('month', month)::date),
  version          int  not null default 1 check (version >= 1),
  is_current       boolean not null default true,
  status           text not null default 'frozen' check (status in ('frozen')),
  source_type      text not null check (source_type in ('reconstructed','frozen')),
  is_reconstructed boolean generated always as (source_type = 'reconstructed') stored,
  badge_ka         text generated always as (case when source_type = 'reconstructed' then 'აღდგენილი' end) stored,
  cutoff_at        timestamptz not null,
  frozen_at        timestamptz not null default now(),
  sync_seen_at     timestamptz,
  rules_version    text not null,
  frozen_by        uuid,
  deal_count       int not null default 0,
  note             text,
  unique (month, version)
);
create unique index if not exists digital_sales_snapshots_one_current
  on public.digital_sales_snapshots (month) where is_current;

create table if not exists public.digital_sales_snapshot_deals (
  snapshot_id        bigint not null references public.digital_sales_snapshots(id) on delete cascade,
  month              date not null,
  deal_id            bigint not null,
  project_raw        text,
  source_id          text,
  source_label       text,
  info_channel       text,
  class_source       text not null check (class_source in ('digital','non_digital','excluded','unknown')),
  class_info         text not null check (class_info   in ('digital','non_digital','excluded','unknown')),
  stage_id_at_cutoff text,
  date_create        timestamptz,
  contract_date      date,
  t2 timestamptz, t3 timestamptz, t4 timestamptz, t5 timestamptz,
  price numeric, amount numeric, currency text,
  in_c boolean not null, in_d_a boolean not null, in_f_a boolean not null, in_h_a boolean not null,
  in_d_b boolean not null, in_f_b boolean not null, in_h_b boolean not null, in_j boolean not null,
  is_junk boolean not null, junk_stage text,
  primary key (snapshot_id, deal_id)
);
create index if not exists digital_sales_snapshot_deals_deal_idx  on public.digital_sales_snapshot_deals (deal_id);
create index if not exists digital_sales_snapshot_deals_month_idx on public.digital_sales_snapshot_deals (month);

create table if not exists public.digital_sales_snapshot_deltas (
  id              bigint generated always as identity primary key,
  snapshot_id     bigint not null references public.digital_sales_snapshots(id) on delete cascade,
  month           date not null,
  deal_id         bigint not null,
  project_raw     text,
  detected_at     timestamptz not null default now(),
  change_type     text not null check (change_type in ('LATE_ADD','CANCELLED','STAGE_OUT','CONTRACT_DATE_CHANGED','SOURCE_CHANGED','INFO_CHANNEL_CHANGED','PRICE_CHANGED','DELETED')),
  metric          text not null,
  old_value       text,
  new_value       text,
  kpi_effect      int not null default 0,
  is_digital      boolean,
  auto_comment_ka text not null,
  manual_comment  text,
  commented_by    uuid,
  commented_at    timestamptz,
  status          text not null default 'new' check (status in ('new','reviewed'))
);
create unique index if not exists digital_sales_snapshot_deltas_uniq
  on public.digital_sales_snapshot_deltas (snapshot_id, deal_id, change_type, metric, coalesce(new_value, ''));
create index if not exists digital_sales_snapshot_deltas_month_idx on public.digital_sales_snapshot_deltas (month);

-- ============================================================ 4. RLS + grants
alter table public.digital_sales_snapshots       enable row level security;
alter table public.digital_sales_snapshot_deals  enable row level security;
alter table public.digital_sales_snapshot_deltas enable row level security;

create policy digital_sales_snapshots_read on public.digital_sales_snapshots
  for select to authenticated
  using ((select public.has_module('sales')) and (select public.has_report('digital_sales')));

create policy digital_sales_snapshot_deals_read on public.digital_sales_snapshot_deals
  for select to authenticated
  using ((select public.has_module('sales')) and (select public.has_report('digital_sales'))
         and ((select public.sees_all_projects()) or public.project_allowed(project_raw)));

create policy digital_sales_snapshot_deltas_read on public.digital_sales_snapshot_deltas
  for select to authenticated
  using ((select public.has_module('sales')) and (select public.has_report('digital_sales'))
         and ((select public.sees_all_projects()) or public.project_allowed(project_raw)));

-- ჩაწერა მხოლოდ SECURITY DEFINER ფუნქციებით (cron / admin RPC)
revoke all on public.digital_sales_snapshots, public.digital_sales_snapshot_deals, public.digital_sales_snapshot_deltas from public, anon;
revoke insert, update, delete, truncate, references, trigger
  on public.digital_sales_snapshots, public.digital_sales_snapshot_deals, public.digital_sales_snapshot_deltas from authenticated;
grant select on public.digital_sales_snapshots, public.digital_sales_snapshot_deals, public.digital_sales_snapshot_deltas to authenticated;
grant all on public.digital_sales_snapshots, public.digital_sales_snapshot_deals, public.digital_sales_snapshot_deltas to service_role;

-- ============================================================ 5. სნეპშოტის აგება / გაყინვა / რეკონსტრუქცია
create or replace function public.digital_sales_build_snapshot(p_month date, p_source_type text, p_note text default null, p_by uuid default null)
returns bigint language plpgsql security definer set search_path = public as $fn$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_cut   timestamptz := public.digital_sales_cutoff(p_month);
  v_ver   int;
  v_id    bigint;
  v_n     int;
begin
  if v_cut > now() then raise exception 'თვე % ჯერ არ დახურულა (cutoff %)', v_month, v_cut; end if;
  perform pg_advisory_xact_lock(hashtext('digital_sales_snapshot'), (extract(year from v_month)*100 + extract(month from v_month))::int);
  select coalesce(max(version), 0) + 1 into v_ver from public.digital_sales_snapshots where month = v_month;
  update public.digital_sales_snapshots set is_current = false where month = v_month and is_current;
  insert into public.digital_sales_snapshots (month, version, is_current, status, source_type, cutoff_at, sync_seen_at, rules_version, frozen_by, note)
  values (v_month, v_ver, true, 'frozen', p_source_type, v_cut,
          (select max(updated_at) from public.sync_state where key in ('cycle','persist')),
          'digital-v1-2026-12-13', p_by, p_note)
  returning id into v_id;
  insert into public.digital_sales_snapshot_deals
  select v_id, v_month, c.deal_id, c.project_raw, c.source_id, c.source_label, c.info_channel,
         c.class_source, c.class_info, c.stage_id_at_cutoff, c.date_create, c.contract_date,
         c.t2, c.t3, c.t4, c.t5, c.price, c.amount, c.currency,
         c.in_c, c.in_d_a, c.in_f_a, c.in_h_a, c.in_d_b, c.in_f_b, c.in_h_b, c.in_j, c.is_junk, c.junk_stage
  from public.digital_sales_compute(v_month, v_cut) c;
  get diagnostics v_n = row_count;
  update public.digital_sales_snapshots set deal_count = v_n where id = v_id;
  return v_id;
end $fn$;

-- cron: წინა თვის გაყინვა. იდემპოტენტური; sync ძველია → 'pending_sync' (retry job-ი მე-8-ში),
-- cutoff-იდან 20 სთ-ის შემდეგ — გაყინვა მაინც, note='sync_stale_forced'.
create or replace function public.digital_sales_freeze_month(p_month date default null)
returns text language plpgsql security definer set search_path = public as $fn$
declare
  v_month date := coalesce(date_trunc('month', p_month)::date,
                           (date_trunc('month', now() at time zone 'Asia/Tbilisi') - interval '1 month')::date);
  v_cut   timestamptz := public.digital_sales_cutoff(v_month);
  v_sync  timestamptz;
begin
  if now() < v_cut then return 'too_early'; end if;
  if exists (select 1 from public.digital_sales_snapshots where month = v_month and is_current) then
    return 'already_frozen';
  end if;
  select max(updated_at) into v_sync from public.sync_state where key in ('cycle','persist');
  if (v_sync is null or v_sync < v_cut) and now() < v_cut + interval '20 hours' then
    return 'pending_sync';
  end if;
  perform public.digital_sales_build_snapshot(v_month, 'frozen',
          case when v_sync is null or v_sync < v_cut then 'sync_stale_forced' end, null);
  return 'frozen';
end $fn$;

create or replace function public.digital_sales_reconstruct(p_from date default '2026-01-01', p_to date default '2026-11-01')
returns int language plpgsql security definer set search_path = public as $fn$
declare m date; n int := 0;
begin
  for m in select generate_series(date_trunc('month', p_from)::date, date_trunc('month', p_to)::date, interval '1 month')::date loop
    if public.digital_sales_cutoff(m) <= now()
       and not exists (select 1 from public.digital_sales_snapshots s where s.month = m and s.is_current) then
      perform public.digital_sales_build_snapshot(m, 'reconstructed', 'deal_stage_history-დან აღდგენილი', null);
      n := n + 1;
    end if;
  end loop;
  return n;
end $fn$;

-- Admin re-freeze (ახალი ვერსია, ძველი ინახება)
create or replace function public.digital_sales_refreeze(p_month date)
returns bigint language plpgsql security definer set search_path = public as $fn$
begin
  if not public.is_admin() then raise exception 'წვდომა აკრძალულია'; end if;
  return public.digital_sales_build_snapshot(p_month, 'frozen', 'admin re-freeze', auth.uid());
end $fn$;

-- ============================================================ 6. Post-close delta log
create or replace function public.digital_sales_detect_deltas(p_month date default null)
returns int language plpgsql security definer set search_path = public as $fn$
declare s record; n int := 0; k int;
begin
  for s in
    select * from public.digital_sales_snapshots
    where is_current
      and (p_month is null and month >= (date_trunc('month', now() at time zone 'Asia/Tbilisi') - interval '12 months')::date
           or month = date_trunc('month', p_month)::date)
  loop
    with m as (select s.month as m0, (s.month + interval '1 month' - interval '1 day')::date as m1),
    sd as (select * from public.digital_sales_snapshot_deals where snapshot_id = s.id),
    live as (
      select d.id, d.project_raw, d.source_id, d.info_channel, d.stage_id, d.contract_date, d.price, d.amount, d.currency,
             public.digital_sales_class_source(d.source_id, d.info_channel) as cls,
             (d.category_id = 0 and d.contract_date between m.m0 and m.m1
              and d.stage_id in ('UC_JZUOYF','UC_TDFF5K','UC_41XZPE','WON')) as live_j
      from public.deals d cross join m
    ),
    ev as (
      -- J: გავიდა
      select sd.deal_id, l.project_raw,
             case when l.id is null then 'DELETED'
                  when l.stage_id = '30' then 'CANCELLED'
                  when l.contract_date is distinct from sd.contract_date and l.stage_id in ('UC_JZUOYF','UC_TDFF5K','UC_41XZPE','WON') then 'CONTRACT_DATE_CHANGED'
                  else 'STAGE_OUT' end as change_type,
             'J' as metric,
             sd.stage_id_at_cutoff || ' / ' || coalesce(sd.contract_date::text, '—') as old_value,
             coalesce(l.stage_id, '—') || ' / ' || coalesce(l.contract_date::text, '—') as new_value,
             -1 as kpi_effect, sd.class_source = 'digital' as is_digital
      from sd left join live l on l.id = sd.deal_id
      where sd.in_j and not coalesce(l.live_j, false)
      union all
      -- J: შემოვიდა (სნეპშოტში არ იყო J-ში)
      select l.id, l.project_raw,
             case when sd.deal_id is not null and sd.contract_date is distinct from l.contract_date then 'CONTRACT_DATE_CHANGED' else 'LATE_ADD' end,
             'J',
             coalesce(sd.stage_id_at_cutoff, '—') || ' / ' || coalesce(sd.contract_date::text, '—'),
             l.stage_id || ' / ' || l.contract_date::text,
             1, l.cls = 'digital'
      from live l left join sd on sd.deal_id = l.id
      where l.live_j and not coalesce(sd.in_j, false)
      union all
      select sd.deal_id, l.project_raw, 'SOURCE_CHANGED', 'source', sd.source_id, l.source_id,
             case when sd.class_source = 'digital' and l.cls <> 'digital' then -1
                  when sd.class_source <> 'digital' and l.cls = 'digital' then 1 else 0 end,
             l.cls = 'digital'
      from sd join live l on l.id = sd.deal_id
      where l.source_id is distinct from sd.source_id
      union all
      select sd.deal_id, l.project_raw, 'INFO_CHANNEL_CHANGED', 'info_channel', sd.info_channel, l.info_channel,
             case when sd.class_source = 'digital' and l.cls <> 'digital' then -1
                  when sd.class_source <> 'digital' and l.cls = 'digital' then 1 else 0 end,
             l.cls = 'digital'
      from sd join live l on l.id = sd.deal_id
      where l.info_channel is distinct from sd.info_channel
      union all
      select sd.deal_id, l.project_raw, 'PRICE_CHANGED', 'price',
             coalesce(sd.price::text, '—') || ' / ' || coalesce(sd.amount::text, '—'),
             coalesce(l.price::text, '—') || ' / ' || coalesce(l.amount::text, '—'),
             0, l.cls = 'digital'
      from sd join live l on l.id = sd.deal_id
      where sd.in_j and (l.price is distinct from sd.price or l.amount is distinct from sd.amount)
    )
    insert into public.digital_sales_snapshot_deltas
      (snapshot_id, month, deal_id, project_raw, change_type, metric, old_value, new_value, kpi_effect, is_digital, auto_comment_ka)
    select s.id, s.month, ev.deal_id, ev.project_raw, ev.change_type, ev.metric, ev.old_value, ev.new_value, ev.kpi_effect, ev.is_digital,
           case ev.change_type
             when 'CANCELLED' then format('გარიგება #%s გაუქმდა გაყინვის შემდეგ (ეტაპი 30); %s-ის J მცირდება 1-ით.', ev.deal_id, to_char(s.month, 'YYYY-MM'))
             when 'STAGE_OUT' then format('გარიგება #%s გავიდა გაყიდულიდან (%s → %s); %s-ის J მცირდება 1-ით.', ev.deal_id, ev.old_value, ev.new_value, to_char(s.month, 'YYYY-MM'))
             when 'LATE_ADD' then format('%s: გარიგება #%s დაემატა J-ს გაყინვის შემდეგ (%s).', to_char(s.month, 'YYYY-MM'), ev.deal_id, ev.new_value)
             when 'CONTRACT_DATE_CHANGED' then format('#%s: ხელშეკრულების თარიღი/ეტაპი %s → %s (J %s).', ev.deal_id, ev.old_value, ev.new_value, case when ev.kpi_effect > 0 then '+1' else '−1' end)
             when 'SOURCE_CHANGED' then format('#%s: წყარო „%s“ → „%s“ (digital: %s).', ev.deal_id, coalesce(ev.old_value, '—'), coalesce(ev.new_value, '—'), case when ev.is_digital then 'კი' else 'არა' end)
             when 'INFO_CHANNEL_CHANGED' then format('#%s: „რა არხით გაიგო“ %s → %s.', ev.deal_id, coalesce(ev.old_value, '—'), coalesce(ev.new_value, '—'))
             when 'PRICE_CHANGED' then format('#%s: ღირებულება %s → %s.', ev.deal_id, ev.old_value, ev.new_value)
             when 'DELETED' then format('#%s წაიშალა Bitrix-დან / გავიდა Pipeline 0-დან (აღმოჩენილია %s).', ev.deal_id, to_char(now() at time zone 'Asia/Tbilisi', 'YYYY-MM-DD'))
           end
    from ev
    on conflict do nothing;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end $fn$;

create or replace function public.digital_sales_set_delta_comment(p_delta_id bigint, p_comment text)
returns void language plpgsql security definer set search_path = public as $fn$
begin
  if not (public.has_module('sales') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.active
                 and (p.role in ('super_admin','executive','department_head') or lower(p.email) = 'g.dvali@biograpi.ge')) then
    raise exception 'წვდომა აკრძალულია';
  end if;
  update public.digital_sales_snapshot_deltas x
     set manual_comment = nullif(left(btrim(coalesce(p_comment, '')), 2000), ''),
         commented_by = auth.uid(), commented_at = now(), status = 'reviewed'
   where x.id = p_delta_id and public.project_allowed(x.project_raw);
  if not found then raise exception 'ჩანაწერი ვერ მოიძებნა'; end if;
end $fn$;

-- ============================================================ 7. წაკითხვის RPC-ები (PR B-სთვის)
-- თვის გარიგებები: დახურული თვე → მიმდინარე სნეპშოტი (p_live=false), სხვაგვარად live (cutoff = now()).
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
  if not (public.has_module('sales') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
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

-- თვიური ტრენდი (ჩარტები 1/2): Digital vs სულ, ორივე რეჟიმი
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
  if not (public.has_module('sales') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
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

-- EXECUTE: შიდა ფუნქციები მხოლოდ postgres/service_role-ისთვის; RPC-ები authenticated-ისთვის
revoke execute on function public.digital_sales_compute(date, timestamptz) from public, anon, authenticated;
revoke execute on function public.digital_sales_build_snapshot(date, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.digital_sales_freeze_month(date) from public, anon, authenticated;
revoke execute on function public.digital_sales_reconstruct(date, date) from public, anon, authenticated;
revoke execute on function public.digital_sales_detect_deltas(date) from public, anon, authenticated;
revoke execute on function public.digital_sales_refreeze(date) from public, anon;
revoke execute on function public.digital_sales_set_delta_comment(bigint, text) from public, anon;
revoke execute on function public.digital_sales_month_deals(date, boolean) from public, anon;
revoke execute on function public.digital_sales_monthly_kpis(date, date) from public, anon;
grant execute on function public.digital_sales_refreeze(date), public.digital_sales_set_delta_comment(bigint, text),
  public.digital_sales_month_deals(date, boolean), public.digital_sales_monthly_kpis(date, date) to authenticated;
grant execute on function public.digital_sales_compute(date, timestamptz), public.digital_sales_build_snapshot(date, text, text, uuid),
  public.digital_sales_freeze_month(date), public.digital_sales_reconstruct(date, date), public.digital_sales_detect_deltas(date) to service_role;

-- ============================================================ 8. 2026 იან–ნოე რეკონსტრუქცია + პირველი delta სკანი
select public.digital_sales_reconstruct('2026-01-01', '2026-11-01');
select public.digital_sales_detect_deltas(null);

-- ============================================================ 9. pg_cron (cron.timezone = GMT)
-- (M+1)-08 00:00 Tbilisi = (M+1)-07 20:00 UTC → გაშვება 20:15 UTC (cutoff + 15 წთ, cont-sync-ისთვის)
select cron.schedule('digital-sales-freeze',       '15 20 7 * *',  $cron$select public.digital_sales_freeze_month()$cron$);
select cron.schedule('digital-sales-freeze-retry', '*/30 * 8 * *', $cron$select public.digital_sales_freeze_month()$cron$);
-- delta სკანი ღამის sync-ის (18:00 UTC) შემდეგ: 18:30 UTC = 22:30 Tbilisi
select cron.schedule('digital-sales-deltas',       '30 18 * * *',  $cron$select public.digital_sales_detect_deltas()$cron$);
