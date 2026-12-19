-- ადმინის ქმედებების ჟურნალი და სინქის მდგომარეობა (19.12.2026, ადმინის PDF-ის მიხედვით, გაგას დასტურით).
-- 1) admin_audit — ვინ, როდის, რა შეცვალა (მოწვევა, წვდომა, გათიშვა, პაროლის დაყენება, წაშლა), ადრე/შემდეგ.
--    მხოლოდ ემატება: შეცვლა და წაშლა ტრიგერით იკრძალება. პაროლი, ბმული და კოდი არ იწერება.
--    ჩანაწერს admin-users ფუნქცია წერს; profiles-ის პირდაპირი ცვლილება (SQL editor და სხვა, არა service_role)
--    ტრიგერით იწერება „profile_change_direct“-ად, რომ ჟურნალს გვერდის ავლით ცვლილება არ გამოეპაროს.
-- 2) admin_audit_list() — მხოლოდ ადმინისთვის (is_admin, MFA aal2).
-- 3) sync_health() — ბოლო წარმატებული სინქი, შეცდომები 24 სთ / 7 დღეში, მიმდინარე ეტაპი. მხოლოდ ადმინისთვის.
-- უსაფრთხოების წესები, როლები და MFA არ იცვლება.
-- Rollback: supabase/rollback/20261219150000_rollback.sql

create table if not exists public.admin_audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  action text not null,
  target_id uuid,
  target_email text,
  before jsonb,
  after jsonb
);
create index if not exists admin_audit_at_idx on public.admin_audit (at desc);
create index if not exists admin_audit_target_idx on public.admin_audit (target_id, at desc);
alter table public.admin_audit enable row level security;
revoke all on table public.admin_audit from anon, authenticated;
revoke all on sequence public.admin_audit_id_seq from anon, authenticated;

create or replace function public.admin_audit_append_only()
returns trigger language plpgsql as $$
begin
  raise exception 'admin_audit მხოლოდ ემატება: ჩანაწერის შეცვლა ან წაშლა აკრძალულია' using errcode = '42501';
end $$;
drop trigger if exists admin_audit_append_only on public.admin_audit;
create trigger admin_audit_append_only before update or delete on public.admin_audit
  for each row execute function public.admin_audit_append_only();

-- profiles-ის ცვლილება admin-users ფუნქციის გარეშე (service_role-ის გარდა ყველა გზა).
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
drop trigger if exists profiles_audit_direct on public.profiles;
create trigger profiles_audit_direct after insert or update or delete on public.profiles
  for each row execute function public.profiles_audit_direct();

create or replace function public.admin_audit_list(p_limit int default 300, p_before bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (select public.is_admin()) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'actor_email', a.actor_email, 'action', a.action,
                                        'target_email', a.target_email, 'before', a.before, 'after', a.after) order by a.id desc)
    from (select * from public.admin_audit
           where p_before is null or id < p_before
           order by id desc limit greatest(1, least(coalesce(p_limit, 300), 2000))) a), '[]'::jsonb);
end $$;
revoke all on function public.admin_audit_list(int, bigint) from public, anon;
grant execute on function public.admin_audit_list(int, bigint) to authenticated;

create or replace function public.sync_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (select public.is_admin()) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'last_success', (select max(coalesce(finished_at, started_at)) from public.sync_runs where status = 'done'),
    'last_run', (select jsonb_build_object('id', id, 'trigger', trigger, 'status', status, 'phase', phase, 'started_at', started_at, 'finished_at', finished_at, 'message', message)
                   from public.sync_runs order by id desc limit 1),
    'errors_24h', (select count(*) from public.sync_runs where status = 'error' and started_at > now() - interval '24 hours'),
    'errors_7d', (select count(*) from public.sync_runs where status = 'error' and started_at > now() - interval '7 days'),
    'runs_24h', (select count(*) from public.sync_runs where started_at > now() - interval '24 hours'),
    'cycle_phase', (select coalesce(value->>'phase', 'done') from public.sync_state where key = 'cycle'),
    'quality_done_at', (select value->>'done_at' from public.sync_state where key = 'crm_quality'),
    'alert', (select value - 'day' - 'count' from public.sync_state where key = 'alert')
  );
end $$;
revoke all on function public.sync_health() from public, anon;
grant execute on function public.sync_health() to authenticated;
