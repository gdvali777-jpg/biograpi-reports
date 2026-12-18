-- Rollback for 20261218160000_finance_payments_2026.sql. Not a migration: do not move under supabase/migrations.
-- Removes the finance payments report and its table, and puts the finance module back to "მალე დაემატება".
-- The 'finance_payments' report key left in profiles.reports is harmless (cleanReports ignores unknown keys).
-- Bitrix webhook #29 scope: see Bitrix Drive → CRM backups → webhook29_scope_asis_2026-12-18.json.

drop function if exists public.finance_payments_report(integer);
drop table if exists public.bx_payments;

update public.modules
set enabled = false
where key = 'finance';
