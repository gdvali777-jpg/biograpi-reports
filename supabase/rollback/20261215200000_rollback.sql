-- Rollback for migrations/20261215200000_sync_freshness_and_deltas_after_sync.sql
-- Not a migration: run by hand in the Supabase SQL editor.
-- The site keeps working without the RPC (it falls back to max(synced_at)).

drop function if exists public.last_successful_sync_at();

-- Restore the original delta-scan schedule (18:30 UTC, ungated).
select cron.schedule('digital-sales-deltas', '30 18 * * *', $cron$select public.digital_sales_detect_deltas()$cron$);
