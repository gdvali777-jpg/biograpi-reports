-- Audit items 4–5 (15.12.2026). Additive: one read-only RPC and one cron schedule change.
-- Rollback: supabase/rollback/20261215200000_rollback.sql
--
-- 1) last_successful_sync_at(): "მონაცემი: ბოლო სინქრონიზაცია …" ხაზი სათაურებში.
--    sync_runs-ს მხოლოდ ადმინი კითხულობს, ამიტომ ყველა აქტიურ მომხმარებელს მხოლოდ ერთი timestamp უბრუნდება.
create or replace function public.last_successful_sync_at()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $fn$
  select max(coalesce(r.finished_at, r.started_at))
  from public.sync_runs r
  where r.status = 'done'
    and (select public.is_active_user());
$fn$;

revoke all on function public.last_successful_sync_at() from public, anon;
grant execute on function public.last_successful_sync_at() to authenticated, service_role;

comment on function public.last_successful_sync_at() is
  'ბოლო წარმატებული Bitrix სინქრონიზაციის დრო (sync_runs.status = done). მხოლოდ აქტიური მომხმარებლისთვის; სხვას null.';

-- 2) Digital Sales delta სკანი სინქის დასრულების შემდეგ.
--    ადრე: 18:30 UTC (22:30 Tbilisi), როცა ღამის სინქი (18:00 UTC-დან, cont-ით) ჯერ მიმდინარეობს — დელტები
--    ნახევრად განახლებულ მონაცემს ადარებდა და (on conflict do nothing) ცრუ დელტა რჩებოდა.
--    ახლა: 20:30 UTC (00:30 Tbilisi) და მხოლოდ მაშინ, როცა სინქის ციკლი დასრულებულია. თუ ციკლი ჯერ ღიაა,
--    იმ ღამის სკანი გამოტოვდება და მომდევნო ღამით მოხდება.
select cron.schedule(
  'digital-sales-deltas',
  '30 20 * * *',
  $cron$select public.digital_sales_detect_deltas() where coalesce((select s.value->>'phase' from public.sync_state s where s.key = 'cycle'), 'done') = 'done'$cron$
);
