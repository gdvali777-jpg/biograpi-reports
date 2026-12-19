-- Rollback 20261219140000_report_usage (აღრიცხული ნახვები იშლება).
select cron.unschedule(jobid) from cron.job where jobname = 'report-views-cleanup';
drop function if exists public.report_usage(int);
drop function if exists public.log_report_view(text);
drop table if exists public.report_views;
delete from supabase_migrations.schema_migrations where version = '20261219140000';
