-- GD 18.12.2026: „Web - 2027 Banner“ is digital also as a value of „რა არხით გაიგო ინფორმაცია“
-- (info_channel). The source (Bitrix source_id 24) is already digital (20261215210000).
-- 1) digital_sales_class_info: 'Web - 2027 Banner' → digital (channel cut in Digital Sales).
-- 2) digital_sales_class_source: CALL / office visit with that channel → digital (like 'ვებ-გვერდი').
-- Exact-once text replacements on the live definitions; nothing else changes.
-- Rollback: supabase/rollback/20261218140000_rollback.sql

do $mig$
declare
  v_def text;
  v_old constant text := '''ვებ-გამომწერი'',''Linkedin''';
  v_new constant text := '''ვებ-გამომწერი'',''Linkedin'',''Web - 2027 Banner''';
  f text;
begin
  foreach f in array array['public.digital_sales_class_info(text)', 'public.digital_sales_class_source(text,text)'] loop
    v_def := pg_get_functiondef(f::regprocedure);
    if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
      raise exception '%: channel list not found exactly once; nothing changed', f;
    end if;
    execute replace(v_def, v_old, v_new);
  end loop;
end $mig$;
