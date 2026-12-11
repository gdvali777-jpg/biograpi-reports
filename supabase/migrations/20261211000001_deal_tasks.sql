-- გარიგებაზე მიბმული ტასკები რეპორტისთვის: „24 სთ — …“ და „Follow-up — …“
-- (ქმნის Bitrix-ის ბიზნეს-პროცესი „24 სთ ტასკი და Follow-up (ახალი გარიგება)“)

create table if not exists public.deal_tasks (
  id             bigint primary key,          -- Bitrix task ID
  deal_id        bigint not null,
  kind           text not null check (kind in ('24h', 'followup')),
  title          text,
  responsible_id bigint,
  status         int,
  created_at     timestamptz,
  deadline       timestamptz,
  closed_at      timestamptz,
  changed_at     timestamptz,
  synced_at      timestamptz not null default now()
);
create index if not exists deal_tasks_deal_idx on public.deal_tasks (deal_id);

alter table public.deal_tasks enable row level security;
drop policy if exists deal_tasks_read on public.deal_tasks;
create policy deal_tasks_read on public.deal_tasks for select to authenticated
  using ((select public.has_module('sales')));

select 'ok' as deal_tasks;
