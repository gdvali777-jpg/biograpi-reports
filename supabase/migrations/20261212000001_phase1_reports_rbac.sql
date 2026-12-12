-- Phase 1: გაუქმება / ბინის ცვლილება, Excel-ის ველები, 4 როლი და RLS.
-- ძველი admin/user მნიშვნელობები რჩება დასაშვები, რომ გაშვების შუალედში ჩაწერა არ გატყდეს.

-- ---------------------------------------------------------------------
-- ეტაპის ჯგუფები: გაუქმება და ბინის ცვლილება
-- ---------------------------------------------------------------------
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.bx_stages'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%grp%'
  loop
    execute format('alter table public.bx_stages drop constraint %I', c);
  end loop;
end $$;

alter table public.bx_stages add constraint bx_stages_grp_check
  check (grp in ('lead','active','booked','contracted','lost','waitlist','cancel','change','aftersale','other'));

-- წესები ემთხვევა domain.ts-ს: 30/31 Pipeline 0, C3:* After Sale, მილსადენი 4 KPI-ში არ შედის.
create or replace function public.classify_stage_group(stage_id text, stage_name text, semantics text, category_id int)
returns text
language plpgsql immutable as $$
declare
  id text := coalesce(stage_id, '');
  name text := coalesce(stage_name, '');
begin
  if id = '31' then return 'change'; end if;
  if id = '30' then return 'cancel'; end if;
  if id like 'C3:%' then return 'aftersale'; end if;
  if category_id in (3, 4) then return 'other'; end if;
  if name ~ 'მომლოდინე' then return 'waitlist'; end if;
  if semantics = 'F' or id ~ '(^|:)LOSE$' or name ~* '^trash$' then return 'lost'; end if;
  if semantics = 'S' or name ~ 'დასრულება|გადასამოწმებელი ხელშეკრულება|დახარვეზებული|პირველი ტრანში' then return 'contracted'; end if;
  if name ~ 'ბინის დაჯავშნა|ხელშეკრულების გაფორმება|ბე-?ს შეთანხმება' then return 'booked'; end if;
  if name ~ 'აქტიური მოლაპარაკება|ჯავშნის რიგი' then return 'active'; end if;
  return 'lead';
end $$;

create or replace function public.normalize_changed_deal(v text)
returns text
language sql immutable as $$
  select nullif((regexp_match(coalesce(v, ''), '\d+'))[1], '')
$$;

create or replace function public.classify_deal_type(
  stage_id text, stage_name text, grp text, category_id int, changed_deal_id text, change_type text
) returns text
language plpgsql immutable as $$
declare
  id text := coalesce(stage_id, '');
  name text := coalesce(stage_name, '');
  g text := coalesce(grp, '');
begin
  if id like 'C3:%' or category_id in (3, 4) or g = 'aftersale' then return 'other'; end if;
  if id = '31' or g = 'change' then return 'change'; end if;
  if id = '30' or g = 'cancel' then return 'cancel'; end if;
  if g = 'contracted' or ((category_id is null or category_id = 0) and name ~ 'დასრულება|გადასამოწმებელი ხელშეკრულება|დახარვეზებული|პირველი ტრანში') then return 'sale'; end if;
  return 'other';
end $$;

update public.bx_stages set grp = 'change' where not grp_locked and id = '31';
update public.bx_stages set grp = 'cancel' where not grp_locked and id = '30';
update public.bx_stages set grp = 'aftersale' where not grp_locked and id like 'C3:%';
update public.bx_stages set grp = 'other' where not grp_locked and category_id = 4 and id not in ('30', '31');

-- ---------------------------------------------------------------------
-- გარიგების ველები სამივე Excel-ის სქემისთვის
-- ---------------------------------------------------------------------
alter table public.deals
  add column if not exists personal_id text,
  add column if not exists info_channel text,
  add column if not exists commission numeric,
  add column if not exists changed_deal_id text,
  add column if not exists change_type text,
  add column if not exists change_date date,
  add column if not exists product_type text,
  add column if not exists cancel_type text,
  add column if not exists cancel_penalty numeric,
  add column if not exists cancel_commission numeric,
  add column if not exists deal_type text not null default 'other',
  add column if not exists apartment text,
  add column if not exists sq_m numeric,
  add column if not exists price numeric;

do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.deals'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%deal_type%'
  loop
    execute format('alter table public.deals drop constraint %I', c);
  end loop;
end $$;

alter table public.deals add constraint deals_deal_type_check
  check (deal_type in ('sale','cancel','change','other'));

create index if not exists deals_deal_type_idx on public.deals (deal_type);
create index if not exists deals_cancel_date_idx on public.deals (contract_cancel_date);

insert into public.bx_field_map (key, field_code, auto, label_ka) values
  ('project',              'UF_CRM_1695822282629', false, 'პროექტი'),
  ('floor',                'UF_CRM_1657706704459', false, 'სართული'),
  ('apartment_no',         'UF_CRM_1657706778710', false, 'ბინის №'),
  ('apartment',            'UF_CRM_1657706778710', false, 'ბინის №'),
  ('area',                 'UF_CRM_1657706595971', false, 'ფართი (მ²)'),
  ('sq_m',                 'UF_CRM_1657706595971', false, 'ფართი (მ²)'),
  ('channel',              'UF_CRM_1684838976302', false, 'რა არხით გაიგო ინფორმაცია'),
  ('info_channel',         'UF_CRM_1684838976302', false, 'რა არხით გაიგო ინფორმაცია'),
  ('contract_date',        'UF_CRM_1667309488937', false, 'ხელშეკრულების გაფორმების თარიღი'),
  ('contract_cancel_date', 'UF_CRM_1719995175781', false, 'კონტრაქტის გაუქმების თარიღი'),
  ('change_date',          'UF_CRM_1727089544092', false, 'გადაცვლის თარიღი'),
  ('changed_deal_id',      'UF_CRM_1722262745',    false, 'changed Deal'),
  ('product_type',         'UF_CRM_1684836296095', false, 'ტიპი (ბინა / კომერციული / პარკინგი)'),
  ('cancel_type',          'UF_CRM_1676377856021', false, 'გაუქმების ტიპი'),
  ('cancel_penalty',       'UF_CRM_1739965423056', false, 'ჯარიმა'),
  ('cancel_commission',    'UF_CRM_1676361478076', false, 'მოშლის საკომისიო'),
  ('personal_id',          null, true, 'პირადი ნომერი/საიდენტიფიკაციო'),
  ('price',                null, true, 'ბინის ღირებულება')
on conflict (key) do update set
  field_code = coalesce(excluded.field_code, public.bx_field_map.field_code),
  auto = excluded.auto,
  label_ka = excluded.label_ka;

-- ფასი Excel-ში = OPPORTUNITY (amount), ცალკე UF არა.
update public.bx_field_map set field_code = null, auto = false, label_ka = 'ბინის ღირებულება (OPPORTUNITY)' where key = 'price';

-- "19,765.90" → 19765.90; "19765,90" → 19765.90
create or replace function public.bx_num(v text) returns numeric
language plpgsql immutable as $$
declare s text; n numeric;
begin
  if v is null or btrim(v) = '' then return null; end if;
  s := split_part(replace(btrim(v), ' ', ''), '|', 1);
  if s ~ '^-?\d{1,3}(,\d{3})+(\.\d+)?$' then s := replace(s, ',', '');
  elsif position(',' in s) > 0 and position('.' in s) = 0 then s := replace(s, ',', '.');
  else s := replace(s, ',', '');
  end if;
  begin
    n := s::numeric;
  exception when others then
    return null;
  end;
  return n;
end $$;

create or replace function public.deals_set_contract_dates() returns trigger
language plpgsql set search_path = public as $$
declare
  c1 text; c2 text;
  k_personal text; k_info text; k_comm text; k_changed text; k_ctype text;
  k_cdate text; k_ptype text; k_cantype text; k_penalty text; k_ccomm text;
  k_apt text; k_sqm text; k_price text;
  st_name text; st_grp text;
begin
  if new.raw is not null then
    select field_code into c1 from bx_field_map where key = 'contract_date';
    select field_code into c2 from bx_field_map where key = 'contract_cancel_date';
    select field_code into k_personal from bx_field_map where key = 'personal_id';
    select field_code into k_info from bx_field_map where key = 'info_channel';
    select field_code into k_comm from bx_field_map where key = 'commission';
    select field_code into k_changed from bx_field_map where key = 'changed_deal_id';
    select field_code into k_ctype from bx_field_map where key = 'change_type';
    select field_code into k_cdate from bx_field_map where key = 'change_date';
    select field_code into k_ptype from bx_field_map where key = 'product_type';
    select field_code into k_cantype from bx_field_map where key = 'cancel_type';
    select field_code into k_penalty from bx_field_map where key = 'cancel_penalty';
    select field_code into k_ccomm from bx_field_map where key = 'cancel_commission';
    select field_code into k_apt from bx_field_map where key = 'apartment';
    select field_code into k_sqm from bx_field_map where key = 'sq_m';
    select field_code into k_price from bx_field_map where key = 'price';

    new.contract_date := case when c1 is null then new.contract_date else public.bx_date(new.raw->>c1) end;
    new.contract_cancel_date := case when c2 is null then new.contract_cancel_date else public.bx_date(new.raw->>c2) end;
    if k_personal is not null then new.personal_id := nullif(btrim(new.raw->>k_personal), ''); end if;
    if k_info is not null then new.info_channel := nullif(btrim(new.raw->>k_info), ''); end if;
    if k_comm is not null then new.commission := public.bx_num(new.raw->>k_comm); end if;
    if k_changed is not null then new.changed_deal_id := public.normalize_changed_deal(new.raw->>k_changed); end if;
    if k_ctype is not null then new.change_type := nullif(btrim(new.raw->>k_ctype), ''); end if;
    if k_cdate is not null then new.change_date := public.bx_date(new.raw->>k_cdate); end if;
    if k_ptype is not null and new.product_type is null then new.product_type := nullif(btrim(new.raw->>k_ptype), ''); end if;
    if k_cantype is not null and new.cancel_type is null then new.cancel_type := nullif(btrim(new.raw->>k_cantype), ''); end if;
    if k_penalty is not null then new.cancel_penalty := public.bx_num(new.raw->>k_penalty); end if;
    if k_ccomm is not null then new.cancel_commission := public.bx_num(new.raw->>k_ccomm); end if;
    if k_apt is not null then new.apartment := nullif(btrim(new.raw->>k_apt), ''); end if;
    if k_sqm is not null then new.sq_m := public.bx_num(new.raw->>k_sqm); end if;
    if k_price is not null then new.price := public.bx_num(new.raw->>k_price); end if;
  end if;

  new.changed_deal_id := public.normalize_changed_deal(new.changed_deal_id);
  new.apartment := coalesce(new.apartment, new.apartment_no);
  new.sq_m := coalesce(new.sq_m, new.area);
  new.price := coalesce(new.price, new.total_price, new.amount);
  new.info_channel := coalesce(new.info_channel, new.channel);

  select name, grp into st_name, st_grp from bx_stages where id = new.stage_id;
  new.deal_type := public.classify_deal_type(
    new.stage_id, st_name, st_grp, new.category_id, new.changed_deal_id, new.change_type
  );
  return new;
end $$;

-- არსებული სტრიქონების deal_type და სარკისეული ველები.
update public.deals set synced_at = synced_at;

-- ---------------------------------------------------------------------
-- ნაგულისხმევი მილსადენები: 0 გაყიდვები, 3 After Sale, 4 გაუქმებული
-- მხოლოდ თუ ჯერ კიდევ ქარხნული [0] არის — ადმინის საკუთარ სიას არ ვეხებით.
-- ---------------------------------------------------------------------
update public.app_settings
set value = jsonb_set(value, '{categories}', '[0,3,4]'::jsonb, true),
    updated_at = now()
where key = 'sync'
  and (
    value->'categories' is null
    or value->'categories' = '[]'::jsonb
    or value->'categories' = '[0]'::jsonb
  );

insert into public.modules (key, name_ka, sort, enabled) values
  ('operations', 'ოპერაციები', 4, false),
  ('admin', 'ადმინისტრირება', 5, true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 4 როლი + ტოგლები. არსებულ მომხმარებლებს წვდომა არ ეკარგებათ.
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists reports text[] not null default '{}';
alter table public.profiles add column if not exists project_scope text[] not null default '{}';
alter table public.profiles add column if not exists can_export boolean;
alter table public.profiles add column if not exists can_view_pii boolean;

-- არსებული მომხმარებლები (user → viewer-ის ჩათვლით) ექსპორტსა და პერსონალურ მონაცემს ინარჩუნებენ.
update public.profiles set can_export = true where can_export is null;
update public.profiles set can_view_pii = true where can_view_pii is null;
alter table public.profiles alter column can_export set default false;
alter table public.profiles alter column can_view_pii set default false;
alter table public.profiles alter column can_export set not null;
alter table public.profiles alter column can_view_pii set not null;

update public.profiles
set reports = array['overview','sales_report','cancellations_report','apartment_changes_report','funnel','lead_cycle','deals']
where coalesce(cardinality(reports), 0) = 0;

do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.profiles'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
end $$;

alter table public.profiles add constraint profiles_role_check
  check (role in ('super_admin','executive','department_head','viewer','admin','user'));

update public.profiles set role = 'super_admin' where role = 'admin';
update public.profiles set role = 'viewer' where role = 'user';

create or replace function public.enforce_gdvali_super_admin()
returns trigger
language plpgsql
set search_path = public as $$
begin
  if lower(coalesce(new.email, '')) = 'g.dvali@biograpi.ge' then
    new.role := 'super_admin';
    new.active := true;
    new.modules := array['sales','marketing','finance','operations','admin'];
    new.reports := array['overview','sales_report','cancellations_report','apartment_changes_report','funnel','lead_cycle','deals'];
    new.project_scope := '{}';
    new.can_export := true;
    new.can_view_pii := true;
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_gdvali on public.profiles;
create trigger profiles_protect_gdvali
  before insert or update on public.profiles
  for each row execute function public.enforce_gdvali_super_admin();

update public.profiles set email = email where lower(email) = 'g.dvali@biograpi.ge';

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (p.role in ('super_admin','admin') or lower(p.email) = 'g.dvali@biograpi.ge')
  );
$$;

create or replace function public.has_module(m text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role in ('super_admin','admin')
        or lower(p.email) = 'g.dvali@biograpi.ge'
        or m = any(p.modules)
      )
  );
$$;

create or replace function public.has_report(r text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role in ('super_admin','admin')
        or lower(p.email) = 'g.dvali@biograpi.ge'
        or r = any(p.reports)
      )
  );
$$;

create or replace function public.can_view_pii()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role in ('super_admin','admin')
        or lower(p.email) = 'g.dvali@biograpi.ge'
        or p.can_view_pii
      )
  );
$$;

-- იგივე ნორმალიზება, რაც ფრონტის normalizeProject-ს (ზუსტი სახელი, არა ქვესტრიქონი).
create or replace function public.normalize_project_name(raw text)
returns text
language plpgsql
immutable
as $$
declare
  part text;
  token text;
  tokens text[] := '{}';
begin
  if raw is null or btrim(raw) = '' then
    return '(არ არის მითითებული)';
  end if;
  foreach part in array string_to_array(raw, ',')
  loop
    token := upper(btrim(part));
    if token = '' or token in ('AFTER_HOURS', 'FU1_SENT', 'ALL PROJECT', 'ALL PROJECTS') then
      continue;
    end if;
    token := btrim(regexp_replace(token, '[-\s]*REAL[-\s]*ESTATE([-\s]*NEW)?$', ''));
    token := btrim(regexp_replace(token, '\s*PRE[-\s]?SALE$', ''));
    token := case token
      when 'LIBRETO' then 'LIBRETTO'
      when 'CHANTANI' then 'CHANTAN'
      when 'HISNI III' then 'HISNI'
      when 'HISNI3' then 'HISNI'
      else token
    end;
    if token <> '' and not token = any(tokens) then
      tokens := tokens || token;
    end if;
  end loop;
  if coalesce(cardinality(tokens), 0) = 0 then
    return '(არ არის მითითებული)';
  end if;
  if cardinality(tokens) > 1 then
    return 'რამდენიმე პროექტი';
  end if;
  return tokens[1];
end $$;

create or replace function public.project_allowed(project_raw text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.active
      and (
        p.role in ('super_admin','admin')
        or lower(p.email) = 'g.dvali@biograpi.ge'
        or coalesce(cardinality(p.project_scope), 0) = 0
        or exists (
          select 1 from unnest(p.project_scope) s
          where s <> ''
            and public.normalize_project_name(project_raw) = upper(btrim(s))
        )
      )
  );
$$;

create or replace function public.sees_all_projects()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.active
      and (
        p.role in ('super_admin','admin')
        or lower(p.email) = 'g.dvali@biograpi.ge'
        or coalesce(cardinality(p.project_scope), 0) = 0
      )
  );
$$;

-- ერთხელ დათვლილი სია, არა can_read_deal(id) ყოველ სტრიქონზე.
create or replace function public.visible_deal_ids()
returns setof bigint
language sql
stable
security definer
set search_path = public
as $$
  select d.id from public.deals d
  where public.project_allowed(d.project_raw);
$$;

create or replace function public.can_read_deal(p_deal_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.deals d
    where d.id = p_deal_id
      and public.has_module('sales')
      and public.project_allowed(d.project_raw)
  );
$$;

create or replace function public.mask_person_name(n text)
returns text language sql immutable as $$
  select case
    when n is null or btrim(n) = '' then null
    else (
      select string_agg(left(part, 1) || '.', ' ')
      from regexp_split_to_table(btrim(n), '\s+') as part
    )
  end
$$;

create or replace function public.mask_personal_id(n text)
returns text language sql immutable as $$
  select case
    when n is null or btrim(n) = '' then null
    when length(regexp_replace(n, '\s', '', 'g')) <= 4 then '••••'
    else repeat('•', length(regexp_replace(n, '\s', '', 'g')) - 4) || right(regexp_replace(n, '\s', '', 'g'), 4)
  end
$$;

-- ხედვა მფლობელის უფლებით კითხულობს deals-ს, მაგრამ სტრიქონს და PII-ს თვითონ ფილტრავს.
-- authenticated-ს პირდაპირ deals აღარ აქვს, რომ პირადი ნომერი გვერდის ავლით არ წაიკითხოს.
create or replace view public.deals_safe as
select
  d.id,
  case when public.can_view_pii() then d.title else public.mask_person_name(d.title) end as title,
  d.category_id, d.stage_id, d.type_id, d.source_id, d.source_name,
  d.channel, d.project_raw, d.block, d.floor, d.apartment_no, d.apt_type,
  d.area, d.price_sqm, d.total_price, d.amount, d.currency,
  d.assigned_by_id, d.assigned_name, d.contact_id,
  case when public.can_view_pii() then d.contact_name else public.mask_person_name(d.contact_name) end as contact_name,
  case when public.can_view_pii() then d.comments else public.mask_person_name(d.comments) end as comments,
  d.utm_source, d.utm_campaign,
  d.date_create, d.date_modify, d.closedate, d.closed,
  d.contract_date, d.contract_cancel_date,
  case when public.can_view_pii() then d.personal_id else public.mask_personal_id(d.personal_id) end as personal_id,
  d.info_channel, d.commission, d.cancel_commission, d.cancel_penalty, d.cancel_type,
  d.changed_deal_id, d.change_type, d.change_date, d.product_type, d.deal_type,
  d.apartment, d.sq_m, d.price, d.synced_at
from public.deals d
where public.has_module('sales') and public.project_allowed(d.project_raw);

revoke all on public.deals_safe from public, anon;
grant select on public.deals_safe to authenticated, service_role;
alter view public.deals_safe set (security_barrier = true);

revoke select on public.deals from authenticated, anon;

drop policy if exists deals_read on public.deals;
create policy deals_read on public.deals for select to authenticated
  using (
    (select public.has_module('sales'))
    and (
      (select public.sees_all_projects())
      or public.project_allowed(project_raw)
    )
  );

drop policy if exists deal_products_read on public.deal_products;
create policy deal_products_read on public.deal_products for select to authenticated
  using (
    (select public.has_module('sales'))
    and (
      (select public.sees_all_projects())
      or deal_id in (select public.visible_deal_ids())
    )
  );

drop policy if exists deal_stage_history_read on public.deal_stage_history;
create policy deal_stage_history_read on public.deal_stage_history for select to authenticated
  using (
    (select public.has_module('sales'))
    and (
      (select public.sees_all_projects())
      or deal_id in (select public.visible_deal_ids())
    )
  );

drop policy if exists deal_tasks_read on public.deal_tasks;
create policy deal_tasks_read on public.deal_tasks for select to authenticated
  using (
    (select public.has_module('sales'))
    and (
      (select public.sees_all_projects())
      or deal_id in (select public.visible_deal_ids())
    )
  );

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare first_user boolean;
declare privileged boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  privileged := first_user or lower(coalesce(new.email, '')) = 'g.dvali@biograpi.ge';
  insert into public.profiles (id, email, full_name, role, modules, reports, project_scope, can_export, can_view_pii)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when privileged then 'super_admin' else 'viewer' end,
    case when privileged then array['sales','marketing','finance','operations','admin'] else '{}' end,
    case when privileged then array['overview','sales_report','cancellations_report','apartment_changes_report','funnel','lead_cycle','deals'] else '{}' end,
    '{}',
    privileged,
    privileged
  )
  on conflict (id) do nothing;
  return new;
end $$;
