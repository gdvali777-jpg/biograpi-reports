-- Rollback 20261219160000_admin_part2 (ვადები და შაბლონები იშლება; უფლებები, რაც ამ დროს ჩართულია, რჩება უვადოდ).
do $$ begin
  if exists (select 1 from cron.job where jobname = 'admin-expiry') then perform cron.unschedule('admin-expiry'); end if;
end $$;
drop function if exists public.admin_expiry_run();
drop table if exists public.role_templates;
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
-- profiles_audit_direct: 20261219150000-ის ვერსია (ვადის ველების გარეშე).
create or replace function public.profiles_audit_direct()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_keys text[] := array['full_name','role','modules','reports','project_scope','can_export','can_view_pii','active'];
  b jsonb; a jsonb;
begin
  if v_role = 'service_role' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    b := (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_keys) k);
    insert into public.admin_audit(actor_id, actor_email, action, target_id, target_email, before, after)
    values (auth.uid(), coalesce(nullif(v_role, ''), current_user), 'profile_delete_direct', old.id, old.email, b, null);
    return old;
  end if;
  if tg_op = 'INSERT' then
    a := (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_keys) k);
    insert into public.admin_audit(actor_id, actor_email, action, target_id, target_email, before, after)
    values (auth.uid(), coalesce(nullif(v_role, ''), current_user), 'profile_insert_direct', new.id, new.email, null, a);
    return new;
  end if;
  b := (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_keys) k where (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k));
  a := (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_keys) k where (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k));
  if a is not null then
    insert into public.admin_audit(actor_id, actor_email, action, target_id, target_email, before, after)
    values (auth.uid(), coalesce(nullif(v_role, ''), current_user), 'profile_change_direct', new.id, new.email, b, a);
  end if;
  return new;
end $$;
alter table public.profiles drop column if exists can_export_until;
alter table public.profiles drop column if exists can_view_pii_until;
delete from supabase_migrations.schema_migrations where version = '20261219160000';
