-- Rollback 20261219120000_sync_alert
select cron.unschedule(jobid) from cron.job where jobname = 'sync-alert';
drop function if exists public.sync_alert_check();
delete from public.sync_state where key = 'alert';
-- Vault-ის ჩანაწერი (სურვილისამებრ): delete from vault.secrets where name = 'sync_alert_webhook';
delete from supabase_migrations.schema_migrations where version = '20261219120000';
