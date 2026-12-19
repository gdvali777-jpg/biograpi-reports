-- სინქრონიზაციის შეცდომის წერილი (19.12.2026, გაგას დასტურით): g.dvali@biograpi.ge.
-- ყოველ 15 წუთში ბაზა ამოწმებს sync_runs-ს. პრობლემისას (ან აღდგენისას) ერთ POST-ს უგზავნის Zapier-ის
-- webhook-ს, რომელიც წერილს აგზავნის (მიმღები Zapier-ის workflow-შია ჩაწერილი, აქ არა).
-- webhook-ის მისამართი რეპოში არ ინახება: Supabase Vault-ში, სახელით 'sync_alert_webhook' (ხელით ჩაიწერება).
-- თუ ის არ არის, შემოწმება არაფერს აგზავნის.
-- პრობლემა:
--   error   — ბოლო გაშვება შეცდომით დასრულდა და 20 წუთში ხელახალმა ცდამ ვერ გამოასწორა;
--   stalled — ციკლი 3 საათზე მეტია ღიაა;
--   stale   — ბოლო 26 საათში წარმატებული გაშვება არ ყოფილა.
-- ერთ პრობლემაზე ერთი წერილი; განმეორება იგივე პრობლემაზე არაუმეტეს 12 საათში ერთხელ; აღდგენისას ერთი წერილი.
-- დღეში მაქსიმუმ 4 წერილი (Email by Zapier-ის ლიმიტის ფარგლებში).
-- Rollback: supabase/rollback/20261219120000_rollback.sql

create or replace function public.sync_alert_check()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  last_done timestamptz;
  cycle_phase text;
  url text;
  st jsonb;
  problem text := null;
  detail text := null;
  today text := to_char(now() at time zone 'Asia/Tbilisi', 'YYYY-MM-DD');
  sent_today int;
  kind text := null;
begin
  select id, started_at, finished_at, trigger, status, phase, message into r
    from public.sync_runs order by id desc limit 1;
  if r.id is null then return 'no-runs'; end if;
  select max(coalesce(finished_at, started_at)) into last_done from public.sync_runs where status = 'done';
  select coalesce(value->>'phase', 'done') into cycle_phase from public.sync_state where key = 'cycle';

  if r.status = 'error' and coalesce(r.finished_at, r.started_at) < now() - interval '20 minutes' then
    problem := 'error';
    detail := format('ბოლო გაშვება (#%s, %s) შეცდომით დასრულდა, ეტაპი: %s. შეცდომა: %s',
      r.id, to_char(r.started_at at time zone 'Asia/Tbilisi', 'DD.MM.YYYY HH24:MI'), coalesce(r.phase, '-'), left(coalesce(r.message, '-'), 300));
  elsif coalesce(cycle_phase, 'done') <> 'done' and r.started_at < now() - interval '3 hours' then
    problem := 'stalled';
    detail := format('სინქრონიზაცია (#%s, დაწყება %s) 3 საათზე მეტია ვერ სრულდება, ეტაპი: %s.',
      r.id, to_char(r.started_at at time zone 'Asia/Tbilisi', 'DD.MM.YYYY HH24:MI'), coalesce(cycle_phase, '-'));
  elsif last_done is null or last_done < now() - interval '26 hours' then
    problem := 'stale';
    detail := format('ბოლო 26 საათში წარმატებული სინქრონიზაცია არ ყოფილა. ბოლო წარმატებული: %s.',
      coalesce(to_char(last_done at time zone 'Asia/Tbilisi', 'DD.MM.YYYY HH24:MI'), 'არასდროს'));
  end if;

  select coalesce((select value from public.sync_state where key = 'alert'), '{}'::jsonb) into st;
  sent_today := case when st->>'day' = today then coalesce((st->>'count')::int, 0) else 0 end;

  if problem is not null then
    if coalesce(st->>'state', 'ok') = 'ok'
       or st->>'problem' is distinct from problem
       or coalesce((st->>'sent_at')::timestamptz, 'epoch') < now() - interval '12 hours' then
      kind := 'problem';
    end if;
  elsif coalesce(st->>'state', 'ok') = 'problem' and r.status = 'done' then
    kind := 'recovered';
    detail := format('სინქრონიზაცია ისევ მუშაობს: გაშვება #%s წარმატებით დასრულდა %s-ზე.',
      r.id, to_char(coalesce(r.finished_at, r.started_at) at time zone 'Asia/Tbilisi', 'DD.MM.YYYY HH24:MI'));
  end if;

  if kind is null then
    if problem is null and coalesce(st->>'state', 'ok') <> 'ok' and r.status <> 'done' then
      return 'waiting';
    end if;
    return coalesce(problem, 'ok');
  end if;

  if sent_today >= 4 then return 'daily-limit'; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'sync_alert_webhook' limit 1;
  if url is null or url !~ '^https://hooks\.zapier\.com/' then return 'no-webhook'; end if;

  perform net.http_post(
    url := url,
    body := jsonb_build_object('kind', kind, 'detail', detail),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 10000);

  insert into public.sync_state(key, value, updated_at)
  values ('alert', jsonb_build_object(
      'state', case when kind = 'recovered' then 'ok' else 'problem' end,
      'problem', problem, 'sent_at', now(), 'day', today, 'count', sent_today + 1, 'last_kind', kind), now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  return 'sent:' || kind;
end $$;

revoke all on function public.sync_alert_check() from public, anon, authenticated;
grant execute on function public.sync_alert_check() to service_role;

comment on function public.sync_alert_check() is
  'Bitrix სინქის შეცდომის/გაჩერების/აღდგენის წერილი Zapier-ის webhook-ით (Vault: sync_alert_webhook). cron sync-alert, */15.';

select cron.unschedule(jobid) from cron.job where jobname = 'sync-alert';
select cron.schedule('sync-alert', '*/15 * * * *', $cron$select public.sync_alert_check()$cron$);
