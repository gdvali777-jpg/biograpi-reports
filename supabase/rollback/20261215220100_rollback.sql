-- Rollback for migrations/20261215220100_contact_deals_report_key.sql (run by hand in the SQL editor).
-- Restores the has_module('sales')-only gate and takes the key off every profile.
do $rb$
declare
  v_new constant text := 'if not ((select public.has_module(''sales'')) and (select public.has_report(''contact_deals''))) then';
  v_old constant text := 'if not (select public.has_module(''sales'')) then';
  v_def text;
begin
  v_def := pg_get_functiondef('public.contact_deals_report(date,date)'::regprocedure);
  if position(v_new in v_def) > 0 then
    execute replace(v_def, v_new, v_old);
  end if;
end $rb$;

update public.profiles set reports = array_remove(reports, 'contact_deals') where 'contact_deals' = any(reports);
