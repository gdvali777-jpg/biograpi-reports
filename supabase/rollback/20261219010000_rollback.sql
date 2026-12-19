-- Rollback for 20261219010000_marketing_client360.sql. Not a migration: do not move under supabase/migrations.
-- Removes the Client 360 View RPC. The 'marketing_client360' key left in profiles.reports is harmless
-- (cleanReports ignores unknown keys). No table or data was created.

drop function if exists public.marketing_client360();
