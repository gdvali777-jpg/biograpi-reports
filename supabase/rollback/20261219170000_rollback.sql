-- Rollback for 20261219170000_itcrm_apartment_check.sql. Not a migration: do not move under supabase/migrations.
-- Removes only the report function and its text helper. The data tables (bx_catalog, site_apartments) and their sync stay as they were.
-- An 'apartment_check' key left in profiles.reports is harmless (unknown keys are ignored).
drop function if exists public.apartment_check_report();
drop function if exists public.apt_check_norm(text);
