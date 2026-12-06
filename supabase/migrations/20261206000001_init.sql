-- =====================================================================
-- Biograpi Reports — საწყისი სქემა
-- მომხმარებლები / როლები / მოდულები, Bitrix24 გარიგებები, პარამეტრები
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------------------------------------------------------------------
-- მოდულები (მიმართულებები)
-- ---------------------------------------------------------------------
create table if not exists public.modules (
  key        text primary key,
  name_ka    text not null,
  sort       int  not null default 0,
  enabled    boolean not null default false   -- false = „მალე“ (ჯერ არ არის აწყობილი)
);

insert into public.modules (key, name_ka, sort, enabled) values
  ('sales',     'გაყიდვები',  1, true),
  ('marketing', 'მარკეტინგი', 2, false),
  ('finance',   'ფინანსები',  3, false)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- პროფილები
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  role        text not null default 'user' check (role in ('admin','user')),
  modules     text[] not null default '{}',
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.role = 'admin' and p.active);
$$;

create or replace function public.has_module(m text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.active
                   and (p.role = 'admin' or m = any(p.modules)));
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active);
$$;

-- ახალი auth მომხმარებლისთვის პროფილის შექმნა.
-- როლს/მოდულებს მეტამონაცემებიდან არ ვიღებთ (უსაფრთხოება) — მათ ადმინის
-- ფუნქცია (admin-users) ანიჭებს. პირველი მომხმარებელი ავტომატურად ადმინია.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, email, full_name, role, modules)
  values (new.id, lower(new.email),
          coalesce(new.raw_user_meta_data->>'full_name', ''),
          case when first_user then 'admin' else 'user' end,
          case when first_user then array['sales','marketing','finance'] else '{}' end)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.modules  enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
-- ჩაწერა მხოლოდ admin-users ფუნქციიდან (service role), კლიენტიდან — არა.

drop policy if exists modules_select on public.modules;
create policy modules_select on public.modules for select to authenticated using (true);
drop policy if exists modules_admin on public.modules;
create policy modules_admin on public.modules for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- პარამეტრები
-- ---------------------------------------------------------------------
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (key, value) values
  ('work_schedule', '{"days":[1,2,3,4,5],"start":"10:00","end":"18:00","tz_offset_min":240}'),
  ('cycle_start_group', '"active"'),
  ('sync', '{"categories":[0],"since":"2026-01-01"}'),
  ('source_groups', '{
     "CRM ფორმა: Website":"ციფრული","Facebook Comment":"ციფრული","Facebook Lead":"ციფრული",
     "Instagram Direct - Instagram Messanger":"ციფრული","Web (მიიღე ფასების ფორმა)":"ციფრული",
     "Web online meeting":"ციფრული","Website 3D Tour":"ციფრული","Website Chat Respond.io":"ციფრული",
     "WhatsApp":"ციფრული","ვებ-გამომწერი":"ციფრული","საიტი – ჰისნი III":"ციფრული",
     "Solo გადმომისამართება":"ბროკერები & პარტნიორები","ბროკერი":"ბროკერები & პარტნიორები",
     "საბროკერო კომპანია":"ბროკერები & პარტნიორები",
     "არსებული კლიენტი":"არსებული კლიენტები & რეფერალი","მობინადრის რეფერალი":"არსებული კლიენტები & რეფერალი",
     "გაყიდვების გენერატორი":"ზარები","ზარი":"ზარები","უკუკავშირი":"ზარები",
     "ვიზიტი ოფისში":"ოფისის ვიზიტი"}'),
  ('project_aliases', '{}'),
  ('bitrix_portal_url', '"https://crm.biograpi.ge"')
on conflict (key) do nothing;

create table if not exists public.holidays (
  day  date primary key,
  name text
);

alter table public.app_settings enable row level security;
alter table public.holidays     enable row level security;

drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select to authenticated using (public.is_active_user());
drop policy if exists settings_write on public.app_settings;
create policy settings_write on public.app_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists holidays_read on public.holidays;
create policy holidays_read on public.holidays for select to authenticated using (public.is_active_user());
drop policy if exists holidays_write on public.holidays;
create policy holidays_write on public.holidays for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- Bitrix24 — ცნობარები
-- ---------------------------------------------------------------------
create table if not exists public.bx_stages (
  id          text primary key,               -- STATUS_ID (მაგ. UC_71FU45, C2:NEW)
  category_id int  not null default 0,
  name        text not null,
  sort        int  not null default 0,
  semantics   text,                           -- P / S / F
  color       text,
  grp         text not null default 'lead'
              check (grp in ('lead','active','booked','contracted','lost','waitlist','other')),
  grp_locked  boolean not null default false  -- ადმინმა შეცვალა → სინქრონიზაცია არ გადააწერს
);

create table if not exists public.bx_users (
  id     int primary key,
  name   text not null,
  active boolean default true
);

create table if not exists public.bx_sources (
  id   text primary key,
  name text not null
);

create table if not exists public.bx_fields (
  code      text primary key,                 -- UF_CRM_...
  label     text,
  type      text,
  multiple  boolean default false,
  items     jsonb                             -- enumeration: [{ID,VALUE}]
);

-- ლოგიკური ველი → Bitrix-ის ველის კოდი
create table if not exists public.bx_field_map (
  key        text primary key,
  field_code text,
  auto       boolean not null default true,   -- true = ავტომატურად ნაპოვნი (სინქრონიზაციამ შეიძლება განაახლოს)
  label_ka   text not null
);

insert into public.bx_field_map (key, label_ka) values
  ('project',      'პროექტი'),
  ('channel',      'რა არხით გაიგო ინფორმაცია'),
  ('apartment_no', 'ბინის №'),
  ('block',        'ბლოკი'),
  ('floor',        'სართული'),
  ('apt_type',     'ბინის ტიპი'),
  ('area',         'ფართი (მ²)'),
  ('price_sqm',    'ფასი 1 მ²'),
  ('total_price',  'ჯამური ღირებულება')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Bitrix24 — გარიგებები
-- ---------------------------------------------------------------------
create table if not exists public.deals (
  id             bigint primary key,
  title          text,
  category_id    int,
  stage_id       text,
  type_id        text,
  source_id      text,
  source_name    text,
  channel        text,
  project_raw    text,
  block          text,
  floor          text,
  apartment_no   text,
  apt_type       text,
  area           numeric,
  price_sqm      numeric,
  total_price    numeric,
  amount         numeric,
  currency       text,
  assigned_by_id int,
  assigned_name  text,
  contact_id     bigint,
  contact_name   text,
  comments       text,
  utm_source     text,
  utm_medium     text,
  utm_campaign   text,
  utm_content    text,
  utm_term       text,
  date_create    timestamptz,
  begindate      timestamptz,
  closedate      timestamptz,
  date_modify    timestamptz,
  closed         boolean,
  raw            jsonb,
  synced_at      timestamptz not null default now()
);
create index if not exists deals_date_create_idx on public.deals (date_create);
create index if not exists deals_stage_idx on public.deals (stage_id);

create table if not exists public.deal_stage_history (
  id           bigint primary key,              -- Bitrix history ID; უარყოფითი = სინქრონიზაციით აღმოჩენილი
  deal_id      bigint not null,
  stage_id     text not null,
  category_id  int,
  type_id      int,                             -- 1 შექმნა, 2 გადაადგილება, 3 ...
  semantic     text,
  created_time timestamptz not null,
  source       text not null default 'bitrix'   -- bitrix / snapshot
);
create index if not exists dsh_deal_idx on public.deal_stage_history (deal_id, created_time);

create table if not exists public.deal_products (
  row_id       bigint primary key,
  deal_id      bigint not null,
  product_id   bigint,
  product_name text,
  price        numeric,
  quantity     numeric,
  measure      text,
  discount_sum numeric,
  sum          numeric
);
create index if not exists dp_deal_idx on public.deal_products (deal_id);

-- სინქრონიზაციის მდგომარეობა და ჟურნალი
create table if not exists public.sync_state (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.sync_runs (
  id          bigserial primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  trigger     text,                           -- manual / cron
  status      text not null default 'running',-- running / partial / done / error
  phase       text,
  message     text,
  stats       jsonb
);

-- RLS — მონაცემებს კითხულობს მხოლოდ „გაყიდვების“ მოდულის მქონე ან ადმინი;
-- წერს მხოლოდ bitrix-sync ფუნქცია (service role).
do $$
declare t text;
begin
  foreach t in array array['bx_stages','bx_users','bx_sources','deals','deal_stage_history','deal_products']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.has_module(''sales''))', t||'_read', t);
  end loop;
end $$;

-- ეტაპების ჯგუფებს ადმინი ცვლის პირდაპირ
drop policy if exists bx_stages_admin on public.bx_stages;
create policy bx_stages_admin on public.bx_stages for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.bx_fields    enable row level security;
alter table public.bx_field_map enable row level security;
alter table public.sync_state   enable row level security;
alter table public.sync_runs    enable row level security;

drop policy if exists bx_fields_read on public.bx_fields;
create policy bx_fields_read on public.bx_fields for select to authenticated using (public.is_admin());
drop policy if exists bx_field_map_read on public.bx_field_map;
create policy bx_field_map_read on public.bx_field_map for select to authenticated using (public.has_module('sales'));
drop policy if exists bx_field_map_admin on public.bx_field_map;
create policy bx_field_map_admin on public.bx_field_map for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists sync_state_read on public.sync_state;
create policy sync_state_read on public.sync_state for select to authenticated using (public.is_admin());
drop policy if exists sync_runs_read on public.sync_runs;
create policy sync_runs_read on public.sync_runs for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- ავტომატური სინქრონიზაციის დაგეგმვა (pg_cron) — იძახებს bitrix-sync ფუნქცია
-- service role-ით; კლიენტს პირდაპირ წვდომა არ აქვს.
-- ---------------------------------------------------------------------
create or replace function public.schedule_bitrix_sync(p_url text, p_secret text, p_minutes int)
returns text language plpgsql security definer set search_path = public, cron as $$
declare cmd text;
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'bitrix-sync';
  if p_minutes is null or p_minutes <= 0 then
    return 'disabled';
  end if;
  cmd := format(
    'select net.http_post(url := %L, headers := %L::jsonb, body := ''{"trigger":"cron"}''::jsonb, timeout_milliseconds := 150000);',
    p_url, json_build_object('Content-Type','application/json','x-sync-secret',p_secret)::text);
  perform cron.schedule('bitrix-sync', format('*/%s * * * *', least(p_minutes, 59)), cmd);
  return 'scheduled';
end $$;

create or replace function public.bitrix_sync_schedule()
returns int language sql security definer set search_path = public, cron as $$
  select coalesce((select nullif(regexp_replace(schedule, '^\*/(\d+).*$', '\1'), schedule)::int
                   from cron.job where jobname = 'bitrix-sync'), 0);
$$;

revoke all on function public.schedule_bitrix_sync(text,text,int) from public, anon, authenticated;
grant execute on function public.schedule_bitrix_sync(text,text,int) to service_role;
revoke all on function public.bitrix_sync_schedule() from public, anon;
grant execute on function public.bitrix_sync_schedule() to authenticated, service_role;

-- სახელის სინქრონიზაცია: მომხმარებელი პაროლის დაყენებისას სახელს წერს auth მეტამონაცემებში
create or replace function public.handle_user_meta_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_user_meta_data->>'full_name','') <> '' and
     new.raw_user_meta_data->>'full_name' is distinct from old.raw_user_meta_data->>'full_name' then
    update public.profiles set full_name = new.raw_user_meta_data->>'full_name', updated_at = now() where id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_meta_updated on auth.users;
create trigger on_auth_user_meta_updated after update of raw_user_meta_data on auth.users
  for each row execute function public.handle_user_meta_update();
