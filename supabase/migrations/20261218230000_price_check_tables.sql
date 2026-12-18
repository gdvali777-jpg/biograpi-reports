-- Price check (ფასების გადამოწმება), step 1: the two data tables filled by bitrix-sync (action "prices", and
-- once a day in the finish phase). Both sources are only read: the Bitrix24 product catalog (crm.product.list)
-- and the public biograpi.ge apartment catalogue (/api/apartment-catalogue + floors/blocks from the project pages).
-- Additive only; no direct access for anon/authenticated (the report reads them through an RPC, step 2).
-- Rollback: supabase/rollback/20261218230000_rollback.sql

create table if not exists public.bx_catalog (
  id           bigint primary key,      -- product ID
  name         text,                    -- NAME (layout name, e.g. თაბორი)
  price        numeric(16,2),           -- PRICE
  currency     text,                    -- CURRENCY_ID
  active       boolean,
  project      text,                    -- PROPERTY_70 პროექტი (upper case)
  block        text,                    -- PROPERTY_71 ბლოკი
  floor        text,                    -- PROPERTY_73 სართული
  apt_no       text,                    -- PROPERTY_74 ბინის ნომერი
  rooms        numeric(6,2),            -- PROPERTY_75 ოთახების რაოდენობა
  bedrooms     numeric(6,2),            -- PROPERTY_180 საძინებლების რაოდენობა
  area_living  numeric(12,2),           -- PROPERTY_77 საცხოვრებელი ფართი
  area_summer  numeric(12,2),           -- PROPERTY_83 საზაფხულო ფართი ჯამში
  area_total   numeric(12,2),           -- PROPERTY_84 საერთო ფართი
  ppm          numeric(12,2),           -- PROPERTY_85 კვ/მ ღირებულება
  ppm_terrace  numeric(12,2),           -- PROPERTY_87 კვ/მ ღირებულება (ტერასა)
  unit_type    text,                    -- PROPERTY_115 ფართის ტიპი
  status       text,                    -- PROPERTY_120 სტატუსი
  synced_at    timestamptz not null default now()
);
create index if not exists bx_catalog_project_no_idx on public.bx_catalog (project, apt_no);
alter table public.bx_catalog enable row level security;
revoke all on table public.bx_catalog from anon, authenticated;

create table if not exists public.site_apartments (
  id            bigint primary key,     -- biograpi.ge apartment id
  project_id    int,
  project_code  text,                   -- Bitrix PROPERTY_70 equivalent (SAKENI, HISNI, …)
  project_name  text,
  block_id      int,
  block_code    text,
  block_name    text,
  floor_id      int,
  floor         text,
  apt_no        text,
  type_name     text,                   -- layout name
  bedrooms      int,                    -- studio = 0
  unit_type     text,                   -- ბინა / პენტჰაუსი
  status_id     int,                    -- 17 თავისუფალი, 18 დაჯავშნილი, 19 გაყიდული
  status        text,
  price         numeric(16,2),
  currency      text,
  ppm           numeric(12,2),
  ppm_terrace   numeric(12,2),
  area          numeric(12,2),
  page_path     text,
  synced_at     timestamptz not null default now()
);
create index if not exists site_apartments_project_no_idx on public.site_apartments (project_code, apt_no);
alter table public.site_apartments enable row level security;
revoke all on table public.site_apartments from anon, authenticated;
