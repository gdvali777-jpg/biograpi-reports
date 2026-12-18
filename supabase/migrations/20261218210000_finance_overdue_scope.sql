-- Overdue first tranches: scope fixed after checking against the 14.12.2026 sample PDF (GD 18.12.2026).
-- 1. Only deals created from 2025-01-01: payments (list 19) are synced from 2025, so for older deals the paid
--    amount would be incomplete and they would look overdue by mistake (e.g. 2023 deals with a restructured plan).
-- 2. Small remainders count as paid: the debt must be over $100 AND over 1% of the first tranche
--    (GEL→USD rate and bank-fee differences; the sample left out $129 of $24,361 and $43 of $14,000).
-- Exact-once text replacement on the live definition; nothing else changes. Rollback: supabase/rollback/20261218210000_rollback.sql

do $mig$
declare
  v_def text;
  v_pair text[];
  v_rep constant text[][] := array[
    array[$q$and ft.payable - coalesce(pd.paid, 0) > 1$q$,
          $q$and ft.payable - coalesce(pd.paid, 0) > greatest(100, ft.payable * 0.01)$q$],
    array[$q$and d.category_id = 0 and d.stage_id in$q$,
          $q$and d.date_create >= date '2025-01-01' and d.category_id = 0 and d.stage_id in$q$]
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
end $mig$;
