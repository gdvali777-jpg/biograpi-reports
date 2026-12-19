-- Rollback for 20261219090000_itcrm_crm_quality.sql. Not a migration: do not move under supabase/migrations.
-- Roll the site back first (main before the IT & CRM PR), then run this.
-- Removes the IT & CRM module, the CRM data quality report, its tables, functions, cron jobs and sync state.
-- The 'crm_data_quality' key / 'itcrm' module left in profiles is harmless (clean* helpers ignore unknown keys).

select cron.unschedule(jobid) from cron.job where jobname in ('crm-quality', 'crm-quality-cont');

drop function if exists public.crm_quality_report(text, int, int, int, date, date);
drop function if exists public.crm_quality_set_dups(jsonb);
drop function if exists public.crm_quality_dup_input();

drop table if exists public.crm_quality_dups;
drop table if exists public.crm_quality_contacts;
drop table if exists public.crm_quality_deals;
drop table if exists public.crm_quality_sections;
drop table if exists public.crm_quality_fields;

delete from public.sync_state where key in ('crm_quality', 'crm_quality_meta', 'crm_quality_lock');
delete from public.modules where key = 'itcrm';
