-- IT & CRM → ბროკერების მიკუთვნების აუდიტი, ნაწილი 1: მონაცემები.
-- Bitrix24-დან მხოლოდ კითხვა (bitrix-sync action "brokers", ცალკე ღამის ციკლი):
--   broker_elements — ორი სია: საბროკერო კომპანიები და ბროკერები (სახელი, ხელშეკრულების ტიპი, %, ნომრის ჰეში + ბოლო 4 ციფრი).
--   broker_contacts — ბროკერზე მიბმული / ბროკერული წყაროს დილების კონტაქტები: შექმნის დრო, წყარო, სახელი, ტელეფონი.
-- პირადი / საიდენტიფიკაციო ნომერი ბაზაში არ ინახება. ცხრილები მხოლოდ service_role-ისთვისაა; რეპორტი RPC-ით იკითხება.
-- არსებულ ცხრილს, ფუნქციას ან cron-ს არ ცვლის. დაბრუნება: supabase/rollback/20261219175000_rollback.sql

create table if not exists public.broker_elements (
  id            bigint primary key,           -- სიის ელემენტის ID (დილის ველის მნიშვნელობა)
  iblock_id     int    not null,
  kind          text   not null check (kind in ('company', 'broker')),
  name          text,
  active        boolean not null default true,
  contract_type text,
  rate          numeric,                       -- 0.03 = 3%
  id_h          text,                          -- პირადი / საიდენტიფიკაციო ნომრის მარილიანი ჰეში
  id_tail       text,                          -- ბოლო 4 ციფრი
  name_key      text,
  props         jsonb  not null default '{}'::jsonb,  -- არაპერსონალური თვისებები: სათაური → მნიშვნელობა
  run_at        timestamptz not null
);

create table if not exists public.broker_contacts (
  id          bigint primary key,
  created_at  timestamptz,
  source_id   text,
  source_desc text,
  name        text,
  phone       text,
  company_el  bigint,
  broker_el   bigint,
  run_at      timestamptz not null
);

alter table public.broker_elements enable row level security;
alter table public.broker_contacts enable row level security;
revoke all on table public.broker_elements, public.broker_contacts from public, anon, authenticated;
grant all on table public.broker_elements, public.broker_contacts to service_role;

-- ბროკერზე მიბმული ან ბროკერული წყაროს დილების კონტაქტები (sync-ისთვის).
create or replace function public.broker_audit_contact_ids()
returns bigint[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(distinct d.contact_id order by d.contact_id), '{}')
  from public.deals d
  where d.contact_id is not null
    and (
      nullif(d.raw->>'UF_CRM_1728566317', '') is not null
      or nullif(d.raw->>'UF_CRM_1728567050', '') is not null
      or d.source_id in ('15', 'UC_28GHC5')
    );
$$;
revoke all on function public.broker_audit_contact_ids() from public, anon, authenticated;
grant execute on function public.broker_audit_contact_ids() to service_role;

-- ღამის ციკლი 06:30 თბილისი: 'crm-quality'-ის ბრძანება, body = {"action":"brokers"}.
do $$
declare j record; post text;
begin
  select command into j from cron.job where jobname = 'crm-quality';
  if j.command is null or position('{"action":"quality"}' in j.command) = 0 then
    raise notice 'crm-quality cron job not found or has another body; broker-audit not scheduled';
    return;
  end if;
  post := replace(rtrim(btrim(j.command, E' \n\r\t'), ';'), '{"action":"quality"}', '{"action":"brokers"}');
  perform cron.unschedule(jobid) from cron.job where jobname in ('broker-audit', 'broker-audit-cont');
  perform cron.schedule('broker-audit', '30 2 * * *', post || ';');
  perform cron.schedule('broker-audit-cont', '*/3 2-3 * * *',
    post || ' where exists (select 1 from public.sync_state where key = ''broker_audit'' and coalesce(value->''cursor'', ''null''::jsonb) <> ''null''::jsonb);');
end $$;
