-- Rollback for migrations/20261215200200_bitrix_portal_url_guard.sql
-- Not a migration: run by hand in the Supabase SQL editor. Restores the 06.12.2026 rule
-- (any active admin or super_admin may write every app_settings key).

drop policy if exists settings_write on public.app_settings;
create policy settings_write on public.app_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.app_settings drop constraint if exists app_settings_bitrix_portal_url_check;

drop function if exists public.can_edit_portal_url();
drop table if exists public.portal_url_editors;
