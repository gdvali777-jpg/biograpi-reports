-- Digital sales monthly KPIs: Trash (stage 21) no longer counted in D / F / H (GD 18.12.2026).
-- Same rule as the page (src/lib/trash.ts): a deal whose stage at the freeze (junk_stage = '21') is Trash stays a
-- lead (C) and in the junk counts, but not in D / F / H. Example: deal 94579 went to booking and to Trash 9 minutes later.
-- Only the D / F / H count lines of digital_sales_monthly_kpis and digital_sales_monthly_kpis_all change
-- (exact-once text replacement on the live definitions); C, J, junk and everything else stay as they are.
-- Rollback: supabase/rollback/20261218190000_rollback.sql

do $mig$
declare
  v_def text;
  v_pair text[];
  v_kpis constant text[][] := array[
    array[$q$where r.in_d_a and r.class_source$q$, $q$where r.in_d_a and coalesce(r.junk_stage, '') <> '21' and r.class_source$q$],
    array[$q$where r.in_f_a and r.class_source$q$, $q$where r.in_f_a and coalesce(r.junk_stage, '') <> '21' and r.class_source$q$],
    array[$q$where r.in_h_a and r.class_source$q$, $q$where r.in_h_a and coalesce(r.junk_stage, '') <> '21' and r.class_source$q$],
    array[$q$where r.in_d_b and r.class_source$q$, $q$where r.in_d_b and coalesce(r.junk_stage, '') <> '21' and r.class_source$q$],
    array[$q$where r.in_f_b and r.class_source$q$, $q$where r.in_f_b and coalesce(r.junk_stage, '') <> '21' and r.class_source$q$],
    array[$q$where r.in_h_b and r.class_source$q$, $q$where r.in_h_b and coalesce(r.junk_stage, '') <> '21' and r.class_source$q$],
    array[$q$filter (where r.in_h_a)::int$q$, $q$filter (where r.in_h_a and coalesce(r.junk_stage, '') <> '21')::int$q$]
  ];
  v_all constant text[][] := array[
    array[$q$filter (where r.in_d_a)::int$q$, $q$filter (where r.in_d_a and coalesce(r.junk_stage, '') <> '21')::int$q$],
    array[$q$filter (where r.in_f_a)::int$q$, $q$filter (where r.in_f_a and coalesce(r.junk_stage, '') <> '21')::int$q$],
    array[$q$filter (where r.in_h_a)::int$q$, $q$filter (where r.in_h_a and coalesce(r.junk_stage, '') <> '21')::int$q$],
    array[$q$filter (where r.in_d_b)::int$q$, $q$filter (where r.in_d_b and coalesce(r.junk_stage, '') <> '21')::int$q$],
    array[$q$filter (where r.in_f_b)::int$q$, $q$filter (where r.in_f_b and coalesce(r.junk_stage, '') <> '21')::int$q$],
    array[$q$filter (where r.in_h_b)::int$q$, $q$filter (where r.in_h_b and coalesce(r.junk_stage, '') <> '21')::int$q$]
  ];
begin
  v_def := pg_get_functiondef('public.digital_sales_monthly_kpis(date,date)'::regprocedure);
  foreach v_pair slice 1 in array v_kpis loop
    if (length(v_def) - length(replace(v_def, v_pair[1], ''))) / length(v_pair[1]) <> 1 then
      raise exception 'digital_sales_monthly_kpis: "%" not found exactly once; nothing changed', v_pair[1];
    end if;
    v_def := replace(v_def, v_pair[1], v_pair[2]);
  end loop;
  execute v_def;

  v_def := pg_get_functiondef('public.digital_sales_monthly_kpis_all(date,date)'::regprocedure);
  foreach v_pair slice 1 in array v_all loop
    if (length(v_def) - length(replace(v_def, v_pair[1], ''))) / length(v_pair[1]) <> 1 then
      raise exception 'digital_sales_monthly_kpis_all: "%" not found exactly once; nothing changed', v_pair[1];
    end if;
    v_def := replace(v_def, v_pair[1], v_pair[2]);
  end loop;
  execute v_def;
end $mig$;
