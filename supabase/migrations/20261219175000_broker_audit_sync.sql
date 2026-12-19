-- IT & CRM → ბროკერების მიკუთვნების აუდიტი, ნაწილი 1: მონაცემები.
-- Bitrix24-დან მხოლოდ კითხვა (bitrix-sync action "brokers", ცალკე ღამის ციკლი):
--   broker_elements — ორი სია: საბროკერო კომპანიები და ბროკერები (სახელი, ხელშეკრულების ტიპი, %, ნომრის ჰეში + ბოლო 4 ციფრი).
--   broker_deals — ბროკერზე მიბმული ან ბროკერული წყაროს დილები (ყველა წელი და ფანელი).
--   broker_contacts — მათი კონტაქტები: შექმნის დრო, წყარო, სახელი, ტელეფონი.
--   broker_contact_deals — იმავე კონტაქტების ყველა დილი (თარიღი, წყარო, ბროკერული თუ არა).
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

-- ბროკერზე მიბმული ან ბროკერული წყაროს (15, UC_28GHC5) დილები, ყველა წელი და ფანელი.
create table if not exists public.broker_deals (
  id          bigint primary key,
  category_id int,
  stage_id    text,
  created_at  timestamptz,
  amount      numeric,
  currency    text,
  assigned    int,
  contact_id  bigint,
  source_id   text,
  company_el  bigint,
  broker_el   bigint,
  broker_text text,
  pct         numeric,                         -- დილის „ბროკერისთვის გადასახდელი %“, 0.03 = 3%
  run_at      timestamptz not null
);
create index if not exists broker_deals_created_idx on public.broker_deals (created_at);
create index if not exists broker_deals_contact_idx on public.broker_deals (contact_id);

-- იმავე კონტაქტების ყველა დილი („ბროკერამდე სხვა დილი“ ნიშნისთვის).
create table if not exists public.broker_contact_deals (
  id          bigint primary key,
  contact_id  bigint not null,
  created_at  timestamptz,
  category_id int,
  source_id   text,
  brokered    boolean not null default false,
  run_at      timestamptz not null
);
create index if not exists broker_contact_deals_contact_idx on public.broker_contact_deals (contact_id, created_at);

alter table public.broker_elements enable row level security;
alter table public.broker_contacts enable row level security;
alter table public.broker_deals enable row level security;
alter table public.broker_contact_deals enable row level security;
revoke all on table public.broker_elements, public.broker_contacts, public.broker_deals, public.broker_contact_deals from public, anon, authenticated;
grant all on table public.broker_elements, public.broker_contacts, public.broker_deals, public.broker_contact_deals to service_role;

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
