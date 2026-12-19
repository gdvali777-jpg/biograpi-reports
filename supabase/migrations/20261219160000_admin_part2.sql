-- ადმინი, ნაწილი 2 (Gaga-ს დასტური 07:55): დროებითი ექსპორტი/პერსონალური, მოწვევის ვადა 7 დღე, როლის შაბლონები.
-- 1) profiles.can_export_until / can_view_pii_until — ვადა გასვლისას უფლება ავტომატურად ითიშება.
--    can_view_pii() ვადას პირდაპირ ამოწმებს (cron-ს არ ელოდება).
-- 2) admin_expiry_run() ყოველ 15 წუთში:
--    - ვადაგასული დროებითი უფლება → false (ჟურნალში grant_expired);
--    - ანგარიში, რომელიც არ შესულა 7 დღეში ბოლო მოწვევიდან/ბმულიდან/ჩართვიდან → active=false (ჟურნალში invite_expired).
--      დაცული ანგარიშები (G.dvali, dvaligaga) არ ითიშება. არსებულ მოლოდინში მყოფ მოწვევებს 7 დღე ეთვლებათ ამ ცვლილებიდან.
-- 3) role_templates — შაბლონები მხოლოდ ადმინისთვის (RLS is_admin()).

alter table public.profiles add column if not exists can_export_until timestamptz;
alter table public.profiles add column if not exists can_view_pii_until timestamptz;

create or replace function public.can_view_pii()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role in ('super_admin','admin')
        or lower(p.email) = 'g.dvali@biograpi.ge'
        or (p.can_view_pii and (p.can_view_pii_until is null or p.can_view_pii_until > now()))
      )
  );
$$;

-- ჟურნალი: ვადის ველებიც + ქმედების სახელი app.audit_action-დან (cron-ის ცვლილებები სწორად ჩანდეს).
create or replace function public.profiles_audit_direct()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_action text := nullif(current_setting('app.audit_action', true), '');
  v_keys text[] := array['full_name','role','modules','reports','project_scope','can_export','can_view_pii','active','can_export_until','can_view_pii_until'];
  b jsonb; a jsonb;
begin
  if v_role = 'service_role' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    b := (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_keys) k);
    insert into public.admin_audit(actor_id, actor_email, action, target_id, target_email, before, after)
    values (auth.uid(), coalesce(nullif(v_role, ''), current_user), coalesce(v_action, 'profile_delete_direct'), old.id, old.email, b, null);
    return old;
  end if;
  if tg_op = 'INSERT' then
    a := (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_keys) k);
    insert into public.admin_audit(actor_id, actor_email, action, target_id, target_email, before, after)
    values (auth.uid(), coalesce(nullif(v_role, ''), current_user), coalesce(v_action, 'profile_insert_direct'), new.id, new.email, null, a);
    return new;
  end if;
  b := (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_keys) k where (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k));
  a := (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_keys) k where (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k));
  if a is not null then
    insert into public.admin_audit(actor_id, actor_email, action, target_id, target_email, before, after)
    values (auth.uid(), coalesce(nullif(v_role, ''), current_user), coalesce(v_action, 'profile_change_direct'), new.id, new.email, b, a);
  end if;
  return new;
end $$;

create or replace function public.admin_expiry_run()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  n_export int := 0; n_pii int := 0; n_invite int := 0;
begin
  perform set_config('app.audit_action', 'grant_expired', true);
  update public.profiles set can_export = false, can_export_until = null, updated_at = now()
   where can_export_until is not null and can_export_until <= now();
  get diagnostics n_export = row_count;
  update public.profiles set can_view_pii = false, can_view_pii_until = null, updated_at = now()
   where can_view_pii_until is not null and can_view_pii_until <= now();
  get diagnostics n_pii = row_count;

  perform set_config('app.audit_action', 'invite_expired', true);
  update public.profiles p set active = false, updated_at = now()
    from auth.users u
   where u.id = p.id
     and p.active
     and u.last_sign_in_at is null
     and lower(coalesce(u.email, p.email, '')) not in ('g.dvali@biograpi.ge', 'dvaligaga@gmail.com')
     and greatest(
           u.created_at,
           coalesce(u.invited_at, u.created_at),
           timestamptz '2026-12-19 09:00:00+00',
           coalesce((select max(a.at) from public.admin_audit a
                      where a.target_id = p.id
                        and a.action in ('invite', 'invite_link', 'invite_resent', 'create_with_password', 'recovery_link', 'recovery_resent', 'reactivate', 'update')),
                    u.created_at)
         ) < now() - interval '7 days';
  get diagnostics n_invite = row_count;
  perform set_config('app.audit_action', '', true);
  return jsonb_build_object('export', n_export, 'pii', n_pii, 'invite', n_invite);
end $$;
revoke all on function public.admin_expiry_run() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'admin-expiry') then perform cron.unschedule('admin-expiry'); end if;
end $$;
select cron.schedule('admin-expiry', '*/15 * * * *', $cron$select public.admin_expiry_run()$cron$);

create table if not exists public.role_templates (
  id bigint generated always as identity primary key,
  name text not null check (length(btrim(name)) between 1 and 60),
  role text not null,
  modules text[] not null default '{}',
  reports text[] not null default '{}',
  project_scope text[] not null default '{}',
  can_export boolean not null default false,
  can_view_pii boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists role_templates_name_idx on public.role_templates (lower(btrim(name)));
alter table public.role_templates enable row level security;
revoke all on table public.role_templates from anon, authenticated;
grant select, insert, delete on table public.role_templates to authenticated;
drop policy if exists role_templates_admin_select on public.role_templates;
create policy role_templates_admin_select on public.role_templates for select to authenticated using ((select public.is_admin()));
drop policy if exists role_templates_admin_insert on public.role_templates;
create policy role_templates_admin_insert on public.role_templates for insert to authenticated
  with check ((select public.is_admin()) and role in ('viewer', 'executive', 'department_head'));
drop policy if exists role_templates_admin_delete on public.role_templates;
create policy role_templates_admin_delete on public.role_templates for delete to authenticated using ((select public.is_admin()));
