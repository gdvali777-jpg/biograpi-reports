-- Rollback for migrations/20261217120000_contact_deals_source_channel.sql (run by hand in the SQL editor).
-- Reverses the three replacements; the rest of the live definition stays as it is.
do $rb$
declare
  v_def text;
  v_pairs text[][] := array[
    array['''manager'', c.assigned_name,
               ''source'', c.source_name,
               ''info_channel'', c.info_channel,
               ''channel'', c.channel,',
          '''manager'', c.assigned_name,'],
    array['d.assigned_name, d.source_name, d.info_channel, d.channel,
           coalesce(h.last_in, d.date_create) as stage_at,',
          'd.assigned_name,
           coalesce(h.last_in, d.date_create) as stage_at,'],
    array['d.amount, d.price, d.total_price, d.assigned_name, d.date_create, d.date_modify, d.contact_name, d.source_name, d.info_channel, d.channel',
          'd.amount, d.price, d.total_price, d.assigned_name, d.date_create, d.date_modify, d.contact_name']
  ];
  i int;
begin
  v_def := pg_get_functiondef('public.contact_deals_report(date,date)'::regprocedure);
  for i in 1 .. array_length(v_pairs, 1) loop
    v_def := replace(v_def, v_pairs[i][1], v_pairs[i][2]);
  end loop;
  execute v_def;
end $rb$;
