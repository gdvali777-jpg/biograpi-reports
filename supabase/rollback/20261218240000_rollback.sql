-- Rollback for 20261218240000_finance_price_check.sql. Not a migration: do not move under supabase/migrations.
-- Removes the report RPC. The 'finance_price_check' key left in profiles.reports is harmless (cleanReports ignores
-- unknown keys). Tables stay: see 20261218230000_rollback.sql.
drop function if exists public.finance_price_check();
