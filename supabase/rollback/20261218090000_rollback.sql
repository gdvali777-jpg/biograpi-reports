-- Rollback for migrations/20261218090000_marketing_active_and_trend_all.sql (run by hand).
-- Both functions are new; dropping them restores the previous state exactly.
drop function if exists public.marketing_ever_active(date, date);
drop function if exists public.digital_sales_monthly_kpis_all(date, date);
