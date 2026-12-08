-- ავტომატური სინქრონიზაცია: 1440 წუთი = დღეში ერთხელ, 22:00 თბილისის დროით (18:00 UTC).
-- ერთ გაშვებას ~110 წამი აქვს; თუ ციკლი ვერ დასრულდა, 'bitrix-sync-cont' ყოველ 5 წუთში
-- აგრძელებს 22:05–23:55, მხოლოდ მაშინ, როცა ციკლი ჯერ კიდევ ღიაა (ახალ გაშვებას არ იწყებს).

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

create or replace function public.bitrix_sync_schedule()
returns int language sql security definer set search_path = public, cron as $$
  select coalesce((
    select case
      when schedule = '0 18 * * *' then 1440
      when schedule ~ '^\*/\d+ ' then regexp_replace(schedule, '^\*/(\d+).*$', '\1')::int
      else 0 end
    from cron.job where jobname = 'bitrix-sync'), 0);
$$;

revoke all on function public.schedule_bitrix_sync(text,text,int) from public, anon, authenticated;
grant execute on function public.schedule_bitrix_sync(text,text,int) to service_role;
revoke all on function public.bitrix_sync_schedule() from public, anon;
grant execute on function public.bitrix_sync_schedule() to authenticated, service_role;

-- არსებული ამოცანის გადაყვანა დღიურ რეჟიმზე (URL და საიდუმლო უცვლელად რჩება არსებული ბრძანებიდან)
do $$
declare j record; post text;
begin
  select jobid, command into j from cron.job where jobname = 'bitrix-sync';
  if j.jobid is null then return; end if;
  post := rtrim(btrim(j.command, E' \n\r\t'), ';');
  perform cron.unschedule(jobid) from cron.job where jobname in ('bitrix-sync', 'bitrix-sync-cont');
  perform cron.schedule('bitrix-sync', '0 18 * * *', post || ';');
  perform cron.schedule('bitrix-sync-cont', '5-55/5 18-19 * * *',
    post || ' where exists (select 1 from public.sync_state where key = ''cycle'' and coalesce(value->>''phase'', ''done'') <> ''done'');');
end $$;

select jobname, schedule, active from cron.job where jobname like 'bitrix-sync%';
