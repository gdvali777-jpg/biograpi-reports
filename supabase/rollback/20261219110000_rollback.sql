-- Rollback 20261219110000_hourly_sync: საათობრივი ამოცანების მოხსნა და schedule_bitrix_sync-ის ძველი ვერსია.
select cron.unschedule(jobid) from cron.job where jobname in ('bitrix-sync-hourly', 'bitrix-sync-hourly-cont');

create or replace function public.schedule_bitrix_sync(p_url text, p_secret text, p_minutes int)
returns text language plpgsql security definer set search_path = public, cron as $$
declare post text;
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('bitrix-sync', 'bitrix-sync-cont');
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
  else
    perform cron.schedule('bitrix-sync', format('*/%s * * * *', least(p_minutes, 59)), post || ';');
  end if;
  return 'scheduled';
end $$;

revoke all on function public.schedule_bitrix_sync(text,text,int) from public, anon, authenticated;
grant execute on function public.schedule_bitrix_sync(text,text,int) to service_role;

delete from supabase_migrations.schema_migrations where version = '20261219110000';
