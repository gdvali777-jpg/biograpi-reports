-- PR B — „დიჯიტალ გაყიდვები“ უფლება + დელტის კომენტარის უფლება.
-- ცხრილებს და KPI ფუნქციებს არ ეხება (ისინი PR A-შია).
-- G.dvali@biograpi.ge რჩება სუპერ ადმინი: როლი, აქტიურობა, ყველა მოდული, ყველა რეპორტი
-- (ახლა digital_sales-ის ჩათვლით), ცარიელი project_scope, ექსპორტი და PII.
--
-- გაყინვის განრიგი (PR A, აქ მხოლოდ შენიშვნა — ფუნქცია არ იცვლება):
-- public.digital_sales_freeze_month კითხულობს sync_state.updated_at-ს.
-- cutoff არის (M+1)-07 20:00 UTC. თუ sync cutoff-ზე ძველია და cutoff-იდან 20 საათი
-- არ გასულა, აბრუნებს pending_sync. 20 საათის შემდეგ ყინავს მაინც და note ხდება
-- sync_stale_forced. cron `digital-sales-freeze` არის 20:15 UTC მე-7 რიცხვში
-- (cutoff-იდან 15 წუთში). ცოცხლად გადავამოწმებთ, რომ 24/7 bitrix-sync-cont
-- cron sync_state-ს სუფთად ანახლებს, რათა იძულებითი sync_stale_forced არ გახდეს ჩვეულებრივი გზა.

update public.profiles
set reports = array_append(reports, 'digital_sales')
where not ('digital_sales' = any (coalesce(reports, '{}')))
  and (
    'sales' = any (coalesce(modules, '{}'))
    or 'overview' = any (coalesce(reports, '{}'))
    or 'funnel' = any (coalesce(reports, '{}'))
    or 'sales_report' = any (coalesce(reports, '{}'))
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
    new.reports := array['overview','sales_report','cancellations_report','apartment_changes_report','funnel','lead_cycle','deals','booking_sla','digital_sales'];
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
    case when privileged then array['overview','sales_report','cancellations_report','apartment_changes_report','funnel','lead_cycle','deals','booking_sla','digital_sales'] else '{}' end,
    '{}',
    privileged,
    privileged
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- კომენტარის უფლება: is_admin() (super_admin / admin / g.dvali@biograpi.ge)
-- პლუს executive და department_head. დანარჩენი როლები რჩება მხოლოდ წაკითხვაზე.
create or replace function public.digital_sales_set_delta_comment(p_delta_id bigint, p_comment text)
returns void language plpgsql security definer set search_path = public as $fn$
begin
  if not (public.has_module('sales') and public.has_report('digital_sales')) then raise exception 'წვდომა აკრძალულია'; end if;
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
