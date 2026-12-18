-- Rollback for 20261218170000_finance_test_payer.sql. Not a migration: do not move under supabase/migrations.
-- Puts the test-payer line of finance_payments_report() back to the 20261218160000 form.

do $rb$
declare
  v_old constant text := $q$when p.payer ~* '(^|\s)test(\s|$)' then 'test'$q$;
  v_new constant text := $q$when p.payer ~* '^test\y' then 'test'$q$;
  v_def text;
begin
  v_def := pg_get_functiondef('public.finance_payments_report(integer)'::regprocedure);
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'line not found exactly once; nothing changed';
  end if;
  execute replace(v_def, v_old, v_new);
end $rb$;
