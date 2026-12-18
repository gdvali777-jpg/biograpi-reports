-- Rollback of 20261218210000_finance_overdue_scope.sql: back to the 20261218200000 rules (debt > $1, any deal date).
do $rb$
declare
  v_def text;
  v_pair text[];
  v_rep constant text[][] := array[
    array[$q$and ft.payable - coalesce(pd.paid, 0) > greatest(100, ft.payable * 0.01)$q$,
          $q$and ft.payable - coalesce(pd.paid, 0) > 1$q$],
    array[$q$and d.date_create >= date '2025-01-01' and d.category_id = 0 and d.stage_id in$q$,
          $q$and d.category_id = 0 and d.stage_id in$q$]
  ];
begin
  v_def := pg_get_functiondef('public.finance_overdue_tranches(date)'::regprocedure);
  foreach v_pair slice 1 in array v_rep loop
    if (length(v_def) - length(replace(v_def, v_pair[1], ''))) / length(v_pair[1]) <> 1 then
      raise exception 'finance_overdue_tranches: "%" not found exactly once; nothing changed', v_pair[1];
    end if;
    v_def := replace(v_def, v_pair[1], v_pair[2]);
  end loop;
  execute v_def;
end $rb$;
