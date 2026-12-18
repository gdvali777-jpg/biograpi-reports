-- Finance follow-up (GD 18.12.2026): test payer recognised in both name orders.
-- Bitrix list 19 keeps surname and first name in separate fields, so a test row can read "555555555 test"
-- as well as "test 555555555". finance_payments_report() only passes the word 'test' for users without
-- can_view_pii(), so the browser can still exclude those rows; that check now matches "test" as a separate word.
-- One line of the live function body changes; everything else stays as it is.
-- Rollback: supabase/rollback/20261218170000_rollback.sql

do $mig$
declare
  v_old constant text := $q$when p.payer ~* '^test\y' then 'test'$q$;
  v_new constant text := $q$when p.payer ~* '(^|\s)test(\s|$)' then 'test'$q$;
  v_def text;
begin
  v_def := pg_get_functiondef('public.finance_payments_report(integer)'::regprocedure);
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'finance_payments_report test-payer line not found exactly once; nothing changed';
  end if;
  execute replace(v_def, v_old, v_new);
end $mig$;
