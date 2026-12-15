-- Audit item 2 (15.12.2026): only https://crm.biograpi.ge, written only by the listed accounts.
-- Rollback: supabase/rollback/20261215200200_rollback.sql
--
-- Before: settings_write let any active admin or super_admin write every app_settings key, including
-- bitrix_portal_url, which the app puts into "Open in Bitrix24" links. A javascript: value would run in the
-- session of whoever clicked it.
-- After:
--   1) a CHECK keeps bitrix_portal_url equal to https://crm.biograpi.ge (optional trailing slash);
--   2) only users listed in public.portal_url_editors may insert, change or delete that one key.
--      Every other key keeps today's rule (is_admin()).
-- The editors are added by hand after this migration (their addresses are not stored in this public repo):
--   insert into public.portal_url_editors (user_id)
--     select id from auth.users where lower(email) in ('<email 1>', '<email 2>');
-- Until a row exists, nobody can change bitrix_portal_url from the app; the SQL editor still can.

create table if not exists public.portal_url_editors (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.portal_url_editors enable row level security;
revoke all on table public.portal_url_editors from public, anon, authenticated;

comment on table public.portal_url_editors is
  'ვის შეუძლია app_settings.bitrix_portal_url-ის შეცვლა. მხოლოდ SQL editor-იდან ივსება.';

create or replace function public.can_edit_portal_url()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select (select public.is_active_user())
     and exists (select 1 from public.portal_url_editors e where e.user_id = auth.uid());
$fn$;
revoke all on function public.can_edit_portal_url() from public, anon;
grant execute on function public.can_edit_portal_url() to authenticated, service_role;

-- 1) the value itself (fails the migration if the live value is anything else — check it first)
alter table public.app_settings drop constraint if exists app_settings_bitrix_portal_url_check;
alter table public.app_settings add constraint app_settings_bitrix_portal_url_check
  check (
    key <> 'bitrix_portal_url'
    or (jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^https://crm\.biograpi\.ge/?$')
  );

-- 2) who may write that key
drop policy if exists settings_write on public.app_settings;
create policy settings_write on public.app_settings for all to authenticated
  using ((select public.is_admin()) and (key <> 'bitrix_portal_url' or (select public.can_edit_portal_url())))
  with check ((select public.is_admin()) and (key <> 'bitrix_portal_url' or (select public.can_edit_portal_url())));
