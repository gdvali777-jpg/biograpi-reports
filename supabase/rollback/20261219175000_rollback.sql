-- 20261219175000_broker_audit_sync.sql-ის დაბრუნება. სხვა ობიექტს არ ეხება.
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('broker-audit', 'broker-audit-cont');
end $$;
drop table if exists public.broker_contact_deals;
drop table if exists public.broker_deals;
drop table if exists public.broker_contacts;
drop table if exists public.broker_elements;
delete from public.sync_state where key in ('broker_audit', 'broker_audit_meta', 'broker_audit_lock');
delete from supabase_migrations.schema_migrations where version = '20261219175000';
