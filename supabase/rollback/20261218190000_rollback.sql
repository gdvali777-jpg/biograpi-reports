-- Rollback for 20261218190000_digital_trend_trash_excluded.sql. Not a migration: do not move under supabase/migrations.
-- Removes the Trash condition from the D / F / H lines of both monthly KPI functions (back to the earlier form).

do $rb$
declare
  v_cond constant text := $q$ and coalesce(r.junk_stage, '') <> '21'$q$;
  v_def text;
  v_fn text;
begin
  foreach v_fn in array array['public.digital_sales_monthly_kpis(date,date)', 'public.digital_sales_monthly_kpis_all(date,date)'] loop
    v_def := pg_get_functiondef(v_fn::regprocedure);
    if position(v_cond in v_def) = 0 then
      raise exception '% has no Trash condition; nothing changed', v_fn;
    end if;
    execute replace(v_def, v_cond, '');
  end loop;
end $rb$;
