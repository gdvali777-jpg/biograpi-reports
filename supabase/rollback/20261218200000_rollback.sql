-- Rollback for 20261218200000_finance_overdue_tranches.sql. Not a migration: do not move under supabase/migrations.
-- Removes the overdue first tranches report and its table. The 'finance_overdue_tranches' key left in
-- profiles.reports is harmless (cleanReports ignores unknown keys). bx_payments rows from 2025 stay; the next
-- payments pass with the old window removes nothing outside 2026, so delete them by hand if needed:
--   delete from public.bx_payments where pay_date < date '2026-01-01';

drop function if exists public.finance_overdue_tranches(date);
drop table if exists public.bx_tranches;
