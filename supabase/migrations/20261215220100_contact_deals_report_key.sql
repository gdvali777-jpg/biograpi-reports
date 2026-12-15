-- Audit leftover (GD 15.12.2026): "კონტაქტის გარიგებები" gets its own report key, contact_deals.
-- Before: everyone with the sales module saw it; there was no per-user switch.
-- After: contact_deals_report() also needs has_report('contact_deals'), and admins can turn it on or off per user
-- in Users like any other report.
-- Nobody loses access today: every profile that has the sales module and an explicit reports list gets
-- 'contact_deals' added. Super admin / admin pass has_report as before.
-- The function body is changed in place (one gate line), so the rest of the live definition stays as it is.
-- Rollback: supabase/rollback/20261215220100_rollback.sql

update public.profiles
   set reports = array_append(reports, 'contact_deals')
 where 'sales' = any(modules)
   and reports is not null
   and not ('contact_deals' = any(reports));

do $mig$
declare
  v_old constant text := 'if not (select public.has_module(''sales'')) then';
  v_new constant text := 'if not ((select public.has_module(''sales'')) and (select public.has_report(''contact_deals''))) then';
  v_def text;
begin
  v_def := pg_get_functiondef('public.contact_deals_report(date,date)'::regprocedure);
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'contact_deals_report gate line not found exactly once; nothing changed';
  end if;
  execute replace(v_def, v_old, v_new);
end $mig$;
