-- Rollback for migrations/20261218120000_digital_j_cancel_keeps_sale.sql (run by hand).
do $rb$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.digital_sales_compute(date,timestamptz)'::regprocedure);
  execute replace(v_def, 'coalesce(x.stage_at in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON'',''30''), false)',
                         'coalesce(x.stage_at in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON''), false)');
  v_def := pg_get_functiondef('public.digital_sales_detect_deltas(date)'::regprocedure);
  execute replace(v_def, 'and d.stage_id in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON'',''30'')) as live_j',
                         'and d.stage_id in (''UC_JZUOYF'',''UC_TDFF5K'',''UC_41XZPE'',''WON'')) as live_j');
end $rb$;
