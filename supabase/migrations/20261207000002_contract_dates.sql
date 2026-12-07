-- ხელშეკრულების გაფორმების / გაუქმების თარიღები (Bitrix-ის UF ველებიდან).
-- გაყიდვები ითვლება ხელშეკრულების გაფორმების თარიღით, ისევე როგორც Bitrix-ის ანგარიშში.
-- მნიშვნელობა deals.raw-დან ტრიგერით ივსება, ამიტომ sync ფუნქციის შეცვლა არ სჭირდება.

alter table public.deals
  add column if not exists contract_date date,
  add column if not exists contract_cancel_date date;

insert into public.bx_field_map (key, field_code, auto, label_ka) values
  ('contract_date',        'UF_CRM_1667309488937', false, 'ხელშეკრულების გაფორმების თარიღი'),
  ('contract_cancel_date', 'UF_CRM_1719995175781', false, 'კონტრაქტის გაუქმების თარიღი')
on conflict (key) do nothing;

-- Bitrix-ის თარიღი "2026-11-03T04:00:00+04:00" → 2026-11-03 (თბილისის დღე)
create or replace function public.bx_date(v text) returns date
language sql immutable as $$
  select case when v ~ '^\d{4}-\d{2}-\d{2}' then left(v, 10)::date end
$$;

-- არსებული გარიგებების შევსება (ტრიგერამდე, ერთი გავლით)
update public.deals set
  contract_date        = public.bx_date(raw->>'UF_CRM_1667309488937'),
  contract_cancel_date = public.bx_date(raw->>'UF_CRM_1719995175781')
where coalesce(raw->>'UF_CRM_1667309488937', '') <> ''
   or coalesce(raw->>'UF_CRM_1719995175781', '') <> '';

create or replace function public.deals_set_contract_dates() returns trigger
language plpgsql set search_path = public as $$
declare c1 text; c2 text;
begin
  select field_code into c1 from bx_field_map where key = 'contract_date';
  select field_code into c2 from bx_field_map where key = 'contract_cancel_date';
  new.contract_date        := case when c1 is null or new.raw is null then null else bx_date(new.raw->>c1) end;
  new.contract_cancel_date := case when c2 is null or new.raw is null then null else bx_date(new.raw->>c2) end;
  return new;
end $$;

drop trigger if exists deals_contract_dates on public.deals;
create trigger deals_contract_dates before insert or update on public.deals
  for each row execute function public.deals_set_contract_dates();

create index if not exists deals_contract_date_idx on public.deals (contract_date);

select count(*) filter (where contract_date between '2026-11-01' and '2026-11-30') as nov_contracts,
       count(*) filter (where contract_date is not null) as with_contract_date
from public.deals;
