-- საათობრივი სინქრონიზაცია სამუშაო საათებში (19.12.2026, გაგას დასტურით).
-- 09:00–20:00 თბილისის დროით (05–16 UTC) ყოველ საათში: მხოლოდ შეცვლილი გარიგებები (DATE_MODIFY), ისტორია, ტასკები.
-- body {"trigger":"cron","light":true} → bitrix-sync ციკლი „მსუბუქია“: ჩარიცხვები, განვადება, ფასები და
-- წაშლილების შემოწმება მხოლოდ 22:00-ის სრულ ციკლში რჩება (იხ. syncCycleLight).
-- არსებული 'bitrix-sync' / 'bitrix-sync-cont' ამოცანები უცვლელია. URL და საიდუმლო არსებული ბრძანებიდან იღება.
-- Rollback: supabase/rollback/20261219110000_rollback.sql

-- 1) ადმინის „შენახვა“ (schedule_bitrix_sync) საათობრივ ამოცანებსაც მართავს: გამორთვა მათაც თიშავს.
create or replace function public.schedule_bitrix_sync(p_url text, p_secret text, p_minutes int)
returns text language plpgsql security definer set search_path = public, cron as $$
declare post text; hourly text;
begin
  perform cron.unschedule(jobid) from cron.job
   where jobname in ('bitrix-sync', 'bitrix-sync-cont', 'bitrix-sync-hourly', 'bitrix-sync-hourly-cont');
  if p_minutes is null or p_minutes <= 0 then
    return 'disabled';
  end if;
  post := format(
    'select net.http_post(url := %L, headers := %L::jsonb, body := ''{"trigger":"cron"}''::jsonb, timeout_milliseconds := 150000)',
    p_url, json_build_object('Content-Type','application/json','x-sync-secret',p_secret)::text);
  if p_minutes >= 1440 then
    perform cron.schedule('bitrix-sync', '0 18 * * *', post || ';');
    perform cron.schedule('bitrix-sync-cont', '5-55/5 18-19 * * *',
      post || ' where exists (select 1 from public.sync_state where key = ''cycle'' and coalesce(value->>''phase'', ''done'') <> ''done'');');
    hourly := replace(post, '{"trigger":"cron"}', '{"trigger":"cron","light":true}');
    perform cron.schedule('bitrix-sync-hourly', '0 5-16 * * *', hourly || ';');
    perform cron.schedule('bitrix-sync-hourly-cont', '5-55/5 5-16 * * *',
      hourly || ' where exists (select 1 from public.sync_state where key = ''cycle'' and coalesce(value->>''phase'', ''done'') <> ''done'');');
  else
    perform cron.schedule('bitrix-sync', format('*/%s * * * *', least(p_minutes, 59)), post || ';');
  end if;
  return 'scheduled';
end $$;

revoke all on function public.schedule_bitrix_sync(text,text,int) from public, anon, authenticated;
grant execute on function public.schedule_bitrix_sync(text,text,int) to service_role;

-- 2) საათობრივი ამოცანები არსებული ღამის ბრძანებიდან (მხოლოდ მაშინ, როცა ღამის რეჟიმი ჩართულია).
do $$
declare j record; hourly text;
begin
  select command, schedule into j from cron.job where jobname = 'bitrix-sync';
  if j.command is null or j.schedule <> '0 18 * * *' or position('{"trigger":"cron"}' in j.command) = 0 then
    raise notice 'bitrix-sync nightly job not found or has another body; hourly sync not scheduled';
    return;
  end if;
  hourly := replace(rtrim(btrim(j.command, E' \n\r\t'), ';'), '{"trigger":"cron"}', '{"trigger":"cron","light":true}');
  perform cron.unschedule(jobid) from cron.job where jobname in ('bitrix-sync-hourly', 'bitrix-sync-hourly-cont');
  perform cron.schedule('bitrix-sync-hourly', '0 5-16 * * *', hourly || ';');
  perform cron.schedule('bitrix-sync-hourly-cont', '5-55/5 5-16 * * *',
    hourly || ' where exists (select 1 from public.sync_state where key = ''cycle'' and coalesce(value->>''phase'', ''done'') <> ''done'');');
end $$;
