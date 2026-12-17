-- GD 17.12.2026, item 10: the contact deals report ("კონტაქტის გარიგებები") shows each deal's source and
-- "რა არხით გაიგო ინფორმაცია".
-- The live function body is changed in place (same pattern as 20261215220100): three exact text
-- replacements, each must match exactly once or nothing changes. Gates, PII rule, filters and every
-- number stay as they are; each deal object only gets three more keys: source, info_channel, channel.
-- Rollback: supabase/rollback/20261217120000_rollback.sql

do $mig$
declare
  v_def text;
  v_pairs text[][] := array[
    -- d0: read the two columns once with the rest
    array['d.amount, d.price, d.total_price, d.assigned_name, d.date_create, d.date_modify, d.contact_name',
          'd.amount, d.price, d.total_price, d.assigned_name, d.date_create, d.date_modify, d.contact_name, d.source_name, d.info_channel, d.channel'],
    -- cdeals: carry them to the per-deal rows
    array['d.assigned_name,
           coalesce(h.last_in, d.date_create) as stage_at,',
          'd.assigned_name, d.source_name, d.info_channel, d.channel,
           coalesce(h.last_in, d.date_create) as stage_at,'],
    -- per-deal JSON
    array['''manager'', c.assigned_name,',
          '''manager'', c.assigned_name,
               ''source'', c.source_name,
               ''info_channel'', c.info_channel,
               ''channel'', c.channel,']
  ];
  i int;
begin
  v_def := pg_get_functiondef('public.contact_deals_report(date,date)'::regprocedure);
  for i in 1 .. array_length(v_pairs, 1) loop
    if (length(v_def) - length(replace(v_def, v_pairs[i][1], ''))) / length(v_pairs[i][1]) <> 1 then
      raise exception 'contact_deals_report: replacement % not found exactly once; nothing changed', i;
    end if;
    v_def := replace(v_def, v_pairs[i][1], v_pairs[i][2]);
  end loop;
  execute v_def;
end $mig$;
