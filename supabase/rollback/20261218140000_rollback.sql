-- Rollback for migrations/20261218140000_web_2027_banner_info_channel_digital.sql (run by hand).
do $rb$
declare v_def text; f text;
begin
  foreach f in array array['public.digital_sales_class_info(text)', 'public.digital_sales_class_source(text,text)'] loop
    v_def := pg_get_functiondef(f::regprocedure);
    execute replace(v_def, '''ვებ-გამომწერი'',''Linkedin'',''Web - 2027 Banner''', '''ვებ-გამომწერი'',''Linkedin''');
  end loop;
end $rb$;
