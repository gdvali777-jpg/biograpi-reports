-- IT & CRM მოდული და რეპორტი „CRM მონაცემების ხარისხი“ (D1 ველების შევსება, R1 ველების რეპორტი და ბარათის სექციები,
-- D3 დუბლიკატები). GD 19.12.2026. მონაცემი: Bitrix24, მხოლოდ კითხვა (bitrix-sync action "quality", ცალკე ღამის ციკლი).
--
-- მხოლოდ ემატება, არსებულს არაფერს ცვლის:
--   * modules: 'itcrm' (IT & CRM), ჩართული. რეპორტის გასაღები 'crm_data_quality' არავის ეძლევა ავტომატურად:
--     ადმინები როლით ხედავენ, სხვებს „მომხმარებლებში“ ერთვება. დამატებით საჭიროა ყველა პროექტზე წვდომა.
--   * crm_quality_* ცხრილები (RLS ჩართული, პოლიტიკის გარეშე: მხოლოდ service_role და security definer ფუნქციები).
--     ინახება: შევსებული ველების ნომრები, შექმნის დღე, პასუხისმგებელი, პროექტი, კონტაქტის ID და დუბლიკატისთვის
--     ტელეფონის / ელფოსტის / პირადი ნომრის / სახელის ჰეში (საიდუმლო მარილით). სახელები, ტელეფონები, პირადი ნომრები — არა.
--   * crm_quality_report(...) — რეპორტის აგრეგატები ფილტრით; crm_quality_dup_input() / crm_quality_set_dups() — მხოლოდ service_role.
--   * cron 'crm-quality' 01:00 UTC (05:00 თბილისი) + 'crm-quality-cont' ყოველ 3 წუთში 01:00–04:59 UTC, სანამ ციკლი ღიაა.
--     ბრძანება (URL და საიდუმლო) აღებულია არსებული 'bitrix-sync' ამოცანიდან, მხოლოდ body იცვლება.
-- Rollback: supabase/rollback/20261219090000_rollback.sql

insert into public.modules (key, name_ka, sort, enabled)
values ('itcrm', 'IT & CRM', 6, true)
on conflict (key) do update set enabled = true;

create table if not exists public.crm_quality_fields (
  entity     char(1)  not null check (entity in ('D', 'C')),   -- D დილი, C კონტაქტი
  code       text     not null,
  ord        smallint not null,                                 -- მუდმივი რიგითი ნომერი (filled მასივში)
  label      text,
  type       text,
  custom     boolean  not null default false,                   -- UF_ ველი
  multiple   boolean  not null default false,
  active     boolean  not null default true,                    -- false = Bitrix-ში აღარ არის
  updated_at timestamptz not null default now(),
  primary key (entity, code),
  unique (entity, ord)
);

create table if not exists public.crm_quality_sections (
  layout  text     not null,   -- D0 Sales ბარათი, D3 After Sale ბარათი, C კონტაქტის ბარათი
  code    text     not null,
  so      smallint not null,   -- სექციის რიგი (99 = ბარათზე არ ჩანს)
  section text     not null,
  fo      smallint not null,   -- ველის რიგი სექციაში
  primary key (layout, code)
);

create table if not exists public.crm_quality_deals (
  id          bigint primary key,
  category_id int,
  d           date,
  project     text,
  assigned    int,
  contact_id  bigint,
  filled      smallint[] not null default '{}',
  run_at      timestamptz not null
);
create index if not exists crm_quality_deals_contact_idx on public.crm_quality_deals (contact_id);
create index if not exists crm_quality_deals_d_idx on public.crm_quality_deals (d);

create table if not exists public.crm_quality_contacts (
  id       bigint primary key,
  d        date,
  assigned int,
  filled   smallint[] not null default '{}',
  pn_h     text,
  phone_h  text[] not null default '{}',
  email_h  text[] not null default '{}',
  name_h   text,
  run_at   timestamptz not null
);
create index if not exists crm_quality_contacts_d_idx on public.crm_quality_contacts (d);

create table if not exists public.crm_quality_dups (
  contact_id bigint primary key,
  group_id   bigint,                        -- null = მხოლოდ „შესამოწმებელი“
  how        smallint not null default 0,   -- 1 პირადი ნომერი, 2 ტელეფონი + სახელი, 4 ელფოსტა + სახელი
  suspect    boolean not null default false
);
create index if not exists crm_quality_dups_group_idx on public.crm_quality_dups (group_id);

alter table public.crm_quality_fields enable row level security;
alter table public.crm_quality_sections enable row level security;
alter table public.crm_quality_deals enable row level security;
alter table public.crm_quality_contacts enable row level security;
alter table public.crm_quality_dups enable row level security;
revoke all on table public.crm_quality_fields, public.crm_quality_sections, public.crm_quality_deals,
  public.crm_quality_contacts, public.crm_quality_dups from anon, authenticated;

-- დუბლიკატების ძებნის შესავალი (ჰეშები) — ერთი პასუხით, bitrix-sync-ისთვის.
create or replace function public.crm_quality_dup_input()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_array(c.id, c.pn_h, c.phone_h, c.email_h, c.name_h) order by c.id), '[]'::jsonb)
  from public.crm_quality_contacts c
  where c.pn_h is not null or cardinality(c.phone_h) > 0 or cardinality(c.email_h) > 0;
$$;

-- დუბლიკატების შედეგის სრული ჩანაცვლება: [[contact_id, group_id|null, how, suspect], ...]
create or replace function public.crm_quality_set_dups(p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  delete from public.crm_quality_dups where true;
  insert into public.crm_quality_dups (contact_id, group_id, how, suspect)
  select (r->>0)::bigint, nullif(r->>1, '')::bigint, coalesce((r->>2)::smallint, 0), coalesce((r->>3)::boolean, false)
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
  on conflict (contact_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.crm_quality_dup_input() from public, anon, authenticated;
revoke all on function public.crm_quality_set_dups(jsonb) from public, anon, authenticated;
grant execute on function public.crm_quality_dup_input() to service_role;
grant execute on function public.crm_quality_set_dups(jsonb) to service_role;

-- რეპორტი. ფილტრი: პროექტი (კოდი, MULTI / OTHER / NONE), პასუხისმგებელი, წელი, თვე, დღიდან, დღემდე (შექმნის თარიღი).
-- წვდომა: has_module('itcrm') + has_report('crm_data_quality') + ყველა პროექტი (ბაზის მთლიანი სურათია).
create or replace function public.crm_quality_report(
  p_project text default null,
  p_manager int default null,
  p_year int default null,
  p_month int default null,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_out jsonb;
begin
  if not ((select public.has_module('itcrm')) and (select public.has_report('crm_data_quality'))) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  if not (select public.sees_all_projects()) then
    raise exception 'ეს რეპორტი მთელ ბაზას აჩვენებს და ყველა პროექტზე წვდომას საჭიროებს' using errcode = '42501';
  end if;
  if p_month is not null and (p_month < 1 or p_month > 12) then
    raise exception 'არასწორი თვე' using errcode = '22023';
  end if;

  with
  deals_f as (
    select q.* from public.crm_quality_deals q
    where (p_project is null or q.project = p_project)
      and (p_manager is null or q.assigned = p_manager)
      and (p_year is null or extract(year from q.d) = p_year)
      and (p_month is null or extract(month from q.d) = p_month)
      and (p_from is null or q.d >= p_from)
      and (p_to is null or q.d <= p_to)
  ),
  cproj as (
    select q.contact_id,
           array_agg(distinct q.project) filter (where q.project is not null and q.project <> 'NONE') as projs,
           bool_or(q.category_id = 3) as asc_client
    from public.crm_quality_deals q
    where q.contact_id is not null
    group by q.contact_id
  ),
  contacts_f as (
    select c.id, c.d, c.filled, coalesce(cp.asc_client, false) as asc_client
    from public.crm_quality_contacts c
    left join cproj cp on cp.contact_id = c.id
    where (p_project is null
           or (p_project = 'NONE' and coalesce(cardinality(cp.projs), 0) = 0)
           or p_project = any(coalesce(cp.projs, '{}')))
      and (p_manager is null or c.assigned = p_manager)
      and (p_year is null or extract(year from c.d) = p_year)
      and (p_month is null or extract(month from c.d) = p_month)
      and (p_from is null or c.d >= p_from)
      and (p_to is null or c.d <= p_to)
  ),
  members as (
    select c.id, c.asc_client, dd.group_id, dd.how
    from contacts_f c join public.crm_quality_dups dd on dd.contact_id = c.id and dd.group_id is not null
  ),
  grp as (
    select m.group_id, count(*) as n, bit_or(m.how) as h from members m group by m.group_id
  )
  select jsonb_build_object(
    'status', (select s.value - 'cursor' || jsonb_build_object('running', s.value->'cursor' is not null and s.value->'cursor' <> 'null'::jsonb,
                                                               'stage', s.value->'cursor'->>'stage')
               from public.sync_state s where s.key = 'crm_quality'),
    'fields', coalesce((select jsonb_agg(jsonb_build_array(f.entity, f.ord, f.code, f.label, f.type, f.custom) order by f.entity desc, f.ord)
                        from public.crm_quality_fields f where f.active), '[]'::jsonb),
    'sections', coalesce((select jsonb_agg(jsonb_build_array(s.layout, s.so, s.section, s.fo, s.code) order by s.layout, s.so, s.fo)
                          from public.crm_quality_sections s), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_array(u.id, u.name, coalesce(u.active, true)) order by u.name)
                       from public.bx_users u
                       where exists (select 1 from public.crm_quality_deals q where q.assigned = u.id)
                          or exists (select 1 from public.crm_quality_contacts c where c.assigned = u.id)), '[]'::jsonb),
    'totals', jsonb_build_object(
      'deals', (select count(*) from deals_f),
      'sales', (select count(*) from deals_f where category_id = 0),
      'after', (select count(*) from deals_f where category_id = 3),
      'contacts', (select count(*) from contacts_f)
    ),
    'deal_fill', coalesce((select jsonb_agg(jsonb_build_array(x.f, x.s, x.a, x.n) order by x.f) from (
        select f, count(*) filter (where q.category_id = 0) as s, count(*) filter (where q.category_id = 3) as a, count(*) as n
        from deals_f q, unnest(q.filled) f group by f) x), '[]'::jsonb),
    'contact_fill', coalesce((select jsonb_agg(jsonb_build_array(x.f, x.n) order by x.f) from (
        select f, count(*) as n from contacts_f c, unnest(c.filled) f group by f) x), '[]'::jsonb),
    'dup', jsonb_build_object(
      'contacts', (select count(*) from contacts_f),
      'dup_records', (select count(*) from members),
      'dup_groups', (select count(*) from grp),
      'asc', (select count(*) from contacts_f where asc_client),
      'asc_dup', (select count(*) from members where asc_client),
      'suspects', (select count(*) from contacts_f c join public.crm_quality_dups dd on dd.contact_id = c.id and dd.suspect),
      'by_pn', (select count(*) from grp where h & 1 > 0),
      'by_phone', (select count(*) from grp where h & 2 > 0),
      'by_email', (select count(*) from grp where h & 4 > 0),
      'size1', (select count(*) from grp where n = 1),
      'size2', (select count(*) from grp where n = 2),
      'size3', (select count(*) from grp where n = 3),
      'size4', (select count(*) from grp where n = 4),
      'size5', (select count(*) from grp where n >= 5)
    ),
    'trend', coalesce((select jsonb_agg(jsonb_build_array(x.m, x.n, x.dups) order by x.m) from (
        select to_char(c.d, 'YYYY-MM') as m, count(*) as n,
               count(*) filter (where dd.group_id is not null and dd.group_id <> c.id) as dups
        from contacts_f c left join public.crm_quality_dups dd on dd.contact_id = c.id
        where c.d is not null
        group by 1) x), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.crm_quality_report(text, int, int, int, date, date) from public, anon;
grant execute on function public.crm_quality_report(text, int, int, int, date, date) to authenticated, service_role;

-- ღამის ციკლი: არსებული 'bitrix-sync' ბრძანება, body = {"action":"quality"}.
do $$
declare j record; post text;
begin
  select command into j from cron.job where jobname = 'bitrix-sync';
  if j.command is null or position('{"trigger":"cron"}' in j.command) = 0 then
    raise notice 'bitrix-sync cron job not found or has another body; crm-quality not scheduled';
    return;
  end if;
  post := replace(rtrim(btrim(j.command, E' \n\r\t'), ';'), '{"trigger":"cron"}', '{"action":"quality"}');
  perform cron.unschedule(jobid) from cron.job where jobname in ('crm-quality', 'crm-quality-cont');
  perform cron.schedule('crm-quality', '0 1 * * *', post || ';');
  perform cron.schedule('crm-quality-cont', '*/3 1-4 * * *',
    post || ' where exists (select 1 from public.sync_state where key = ''crm_quality'' and coalesce(value->''cursor'', ''null''::jsonb) <> ''null''::jsonb);');
end $$;
