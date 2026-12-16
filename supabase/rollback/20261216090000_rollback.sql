-- Rollback for migrations/20261216090000_cold_leads_report.sql (run by hand in the SQL editor).
-- Roll the site back first (main before the Cold Leads merge), so nobody calls the dropped RPC.
drop function if exists public.cold_leads_report(integer, integer, text, text, text);
drop function if exists public.bx_uf_text(jsonb, text);
delete from public.app_settings where key = 'cold_leads';
update public.profiles set reports = array_remove(reports, 'cold_leads') where 'cold_leads' = any(reports);
drop table if exists public.bx_contacts;
