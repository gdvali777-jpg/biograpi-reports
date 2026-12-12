-- ჯავშნის თარიღი, რეზერვაციის ვადა, კომენტარი და SLA შეტყობინების წაკითხვა.
-- აქტიური ჯავშანი (UC_5MVO1H / UC_CJOUU6 / UC_VBOXJO) DATE_CREATE-ით აღარ იჭრება — ეს სინქის ფუნქციაშია.

alter table public.deals
  add column if not exists booked_at timestamptz,
  add column if not exists reservation_deadline date,
  add column if not exists booking_comment text,
  add column if not exists booking_comment_by uuid,
  add column if not exists booking_comment_at timestamptz;

comment on column public.deals.booked_at is
  'Pipeline 0: სამ დაჯავშნილ ეტაპზე პირველი შესვლა. შიდა გადასვლა და ხელახალი შესვლა არ ანულებს.';
comment on column public.deals.reservation_deadline is
  'Bitrix UF_CRM_1677133854484 — რეზერვაციის ვადა';
comment on column public.deals.booking_comment is
  'ჯავშნის კომენტარი. ცარიელი ნიშნავს ნაგულისხმევ ტექსტს ინტერფეისში.';

create index if not exists deals_booked_at_idx on public.deals (booked_at);
create index if not exists deals_active_booked_idx on public.deals (stage_id) where category_id = 0;

insert into public.bx_field_map (key, field_code, auto, label_ka) values
  ('reservation_deadline', 'UF_CRM_1677133854484', false, 'რეზერვაციის ვადა'),
  ('booked_at_primary', 'UF_CRM_1763463082411', false, 'ჯავშნის თარიღი (ძირითადი)'),
  ('booked_at_secondary', 'UF_CRM_1689172429932', false, 'ჯავშნის თარიღი (სარეზერვო)')
on conflict (key) do update set
  field_code = coalesce(excluded.field_code, public.bx_field_map.field_code),
  auto = excluded.auto,
  label_ka = excluded.label_ka;

create or replace function public.bx_timestamptz(v text) returns timestamptz
language plpgsql immutable as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  if v ~ '^\d{4}-\d{2}-\d{2}$' then return (v || ' 00:00:00+04')::timestamptz; end if;
  if v ~ '^\d{4}-\d{2}-\d{2}' then return v::timestamptz; end if;
  return null;
exception when others then
  return null;
end $$;

-- რეზერვაციის ვადა raw-დან, ისევე როგორც ხელშეკრულების თარიღები.
create or replace function public.deals_set_contract_dates() returns trigger
language plpgsql set search_path = public as $$
declare
  c1 text; c2 text;
  k_personal text; k_info text; k_comm text; k_changed text; k_ctype text;
  k_cdate text; k_ptype text; k_cantype text; k_penalty text; k_ccomm text;
  k_apt text; k_sqm text; k_price text; k_reserve text;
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
    select field_code into k_reserve from bx_field_map where key = 'reservation_deadline';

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
    if k_reserve is not null then new.reservation_deadline := public.bx_date(new.raw->>k_reserve); end if;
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

-- booked_at მხოლოდ სადაც ჯერ ცარიელია: ისტორიის ყველაზე ადრეული დაჯავშნილი ეტაპი, შემდეგ UF.
-- უკვე ჩაწერილ თარიღს ეს განახლება არ ეხება.
update public.deals d
set booked_at = coalesce(
  (
    select min(h.created_time)
    from public.deal_stage_history h
    where h.deal_id = d.id
      and h.stage_id in ('UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO')
      and coalesce(h.category_id, 0) = 0
  ),
  public.bx_timestamptz(d.raw->>'UF_CRM_1763463082411'),
  public.bx_timestamptz(d.raw->>'UF_CRM_1689172429932')
)
where d.category_id = 0
  and d.booked_at is null
  and (
    exists (
      select 1 from public.deal_stage_history h
      where h.deal_id = d.id
        and h.stage_id in ('UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO')
        and coalesce(h.category_id, 0) = 0
    )
    or coalesce(d.raw->>'UF_CRM_1763463082411', '') <> ''
    or coalesce(d.raw->>'UF_CRM_1689172429932', '') <> ''
  );

update public.deals
set reservation_deadline = public.bx_date(raw->>'UF_CRM_1677133854484')
where reservation_deadline is null
  and coalesce(raw->>'UF_CRM_1677133854484', '') <> '';

-- სინქი წერს მხოლოდ უფრო ადრეულ booked_at-ს. გვიანი ხელახალი შესვლა არ იმარჯვებს.
create or replace function public.set_booked_at_many(p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = public as $$
declare n int;
begin
  update public.deals d
  set booked_at = x.booked_at
  from (
    select (item->>'id')::bigint as id,
           (item->>'booked_at')::timestamptz as booked_at
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) item
    where coalesce(item->>'booked_at', '') <> ''
  ) x
  where d.id = x.id
    and d.category_id = 0
    and (d.booked_at is null or x.booked_at < d.booked_at);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.set_booked_at_many(jsonb) from public, anon, authenticated;
grant execute on function public.set_booked_at_many(jsonb) to service_role;

create or replace function public.set_booking_comment(p_deal_id bigint, p_comment text)
returns void
language plpgsql
security definer
set search_path = public as $$
begin
  if not public.has_report('booking_sla') then
    raise exception 'წვდომა აკრძალულია';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.active
      and p.role in ('super_admin', 'executive', 'department_head')
  ) then
    raise exception 'წვდომა აკრძალულია';
  end if;
  if not exists (
    select 1 from public.deals d
    where d.id = p_deal_id
      and d.category_id = 0
      and public.project_allowed(d.project_raw)
  ) then
    raise exception 'გარიგება ვერ მოიძებნა';
  end if;
  update public.deals
  set booking_comment = nullif(left(btrim(coalesce(p_comment, '')), 2000), ''),
      booking_comment_by = auth.uid(),
      booking_comment_at = now(),
      synced_at = now()
  where id = p_deal_id;
end $$;

revoke all on function public.set_booking_comment(bigint, text) from public, anon;
grant execute on function public.set_booking_comment(bigint, text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- შეტყობინების წაკითხვა — თითო მომხმარებელი თავის ჩანაწერს ხედავს და წერს.
-- ---------------------------------------------------------------------
create table if not exists public.booking_sla_notification_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  deal_id bigint not null,
  read_at timestamptz not null default now(),
  primary key (user_id, deal_id)
);

alter table public.booking_sla_notification_reads enable row level security;

drop policy if exists booking_sla_reads_select on public.booking_sla_notification_reads;
create policy booking_sla_reads_select on public.booking_sla_notification_reads
  for select to authenticated using (user_id = auth.uid());

drop policy if exists booking_sla_reads_insert on public.booking_sla_notification_reads;
create policy booking_sla_reads_insert on public.booking_sla_notification_reads
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists booking_sla_reads_update on public.booking_sla_notification_reads;
create policy booking_sla_reads_update on public.booking_sla_notification_reads
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists booking_sla_reads_delete on public.booking_sla_notification_reads;
create policy booking_sla_reads_delete on public.booking_sla_notification_reads
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.booking_sla_notification_reads to authenticated;
grant all on public.booking_sla_notification_reads to service_role;

-- security_barrier რჩება, სახელი/სათაური/კომენტარი/პირადი ნომერი იფარება.
-- create or replace view reloption-ს ვერ ცვლის, ამიტომ ხედვა თავიდან იქმნება.
drop view if exists public.deals_safe;
create view public.deals_safe
with (security_barrier = true) as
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
  d.apartment, d.sq_m, d.price, d.synced_at,
  d.booked_at, d.reservation_deadline, d.booking_comment,
  d.booking_comment_by, d.booking_comment_at
from public.deals d
where public.has_module('sales') and public.project_allowed(d.project_raw);

revoke all on public.deals_safe from public, anon;
grant select on public.deals_safe to authenticated, service_role;

-- ჯავშნის რეპორტი კატალოგში. სუპერ ადმინი, აღმასრულებელი და დეპარტამენტის ხელმძღვანელი ხედავს.
update public.profiles
set reports = reports || array['booking_sla']::text[]
where not ('booking_sla' = any(reports))
  and (
    role in ('super_admin', 'executive', 'department_head', 'admin')
    or (
      'deals' = any(reports)
      and 'sales_report' = any(reports)
      and 'cancellations_report' = any(reports)
      and 'apartment_changes_report' = any(reports)
    )
  );

create or replace function public.enforce_gdvali_super_admin()
returns trigger
language plpgsql
set search_path = public as $$
begin
  if lower(coalesce(new.email, '')) = 'g.dvali@biograpi.ge' then
    new.role := 'super_admin';
    new.active := true;
    new.modules := array['sales','marketing','finance','operations','admin'];
    new.reports := array['overview','sales_report','cancellations_report','apartment_changes_report','funnel','lead_cycle','deals','booking_sla'];
    new.project_scope := '{}';
    new.can_export := true;
    new.can_view_pii := true;
  end if;
  return new;
end $$;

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
    case when privileged then array['overview','sales_report','cancellations_report','apartment_changes_report','funnel','lead_cycle','deals','booking_sla'] else '{}' end,
    '{}',
    privileged,
    privileged
  )
  on conflict (id) do nothing;
  return new;
end $$;
