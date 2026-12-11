-- ბრაუზერის ქეშის „stamp“ მოთხოვნისთვის (max synced_at) — სწრაფი წაკითხვა
create index if not exists deals_synced_at_idx on public.deals (synced_at desc);
create index if not exists deal_tasks_synced_at_idx on public.deal_tasks (synced_at desc);
