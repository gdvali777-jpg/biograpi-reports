-- GD 18.12.2026: one sales rule across the portal. A contract counts as a sale in its contract-date
-- month when the deal is in one of the 4 sale stages OR was cancelled afterwards (stage 30).
-- Cancellation no longer removes the sale (it shows in its own cancellation month). Apartment change (31)
-- is NOT counted: the new deal is the sale.
-- Digital sales: J (contract) in digital_sales_compute and live_j in digital_sales_detect_deltas.
-- Exact-once text replacements on the live definitions; if a string is not found exactly once,
-- nothing changes. Already-frozen snapshots are not touched.
-- Rollback: supabase/rollback/20261218120000_rollback.sql

do $mig$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.digital_sales_compute(date,timestamptz)'::regprocedure);
  v_old := 'coalesce(x.stage_at in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON''), false)';
  v_new := 'coalesce(x.stage_at in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON'',''30''), false)';
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'digital_sales_compute: J expression not found exactly once; nothing changed';
  end if;
  execute replace(v_def, v_old, v_new);

  v_def := pg_get_functiondef('public.digital_sales_detect_deltas(date)'::regprocedure);
  v_old := 'and d.stage_id in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON'')) as live_j';
  v_new := 'and d.stage_id in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON'',''30'')) as live_j';
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'digital_sales_detect_deltas: live_j expression not found exactly once; nothing changed';
  end if;
  execute replace(v_def, v_old, v_new);
end $mig$;
