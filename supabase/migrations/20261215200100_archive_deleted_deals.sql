-- Audit item 7 (15.12.2026): deals deleted in Bitrix24 leave the reports.
-- Additive: one archive table and two service-role functions. Nothing is deleted for good:
-- archived rows keep every column and can be moved back with restore_archived_deals().
-- Rollback: supabase/rollback/20261215200100_rollback.sql
--
-- The weekly check runs inside the bitrix-sync Edge Function after the nightly cycle. It archives only
-- deals that Bitrix itself answers "Not found" for (crm.deal.get), and stops without archiving anything if
-- more than max(100, 2%) of deals would go — that would point to a Bitrix or webhook problem, not deletions.

create table if not exists public.deals_deleted (like public.deals including defaults);
alter table public.deals_deleted
  add column if not exists archived_at    timestamptz not null default now(),
  add column if not exists archive_reason text not null default 'bitrix_deleted';
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.deals_deleted'::regclass and contype = 'p') then
    alter table public.deals_deleted add primary key (id);
  end if;
end $$;

alter table public.deals_deleted enable row level security;
drop policy if exists deals_deleted_admin_read on public.deals_deleted;
create policy deals_deleted_admin_read on public.deals_deleted
  for select to authenticated using ((select public.is_admin()));
revoke all on table public.deals_deleted from anon;
revoke insert, update, delete, truncate on table public.deals_deleted from authenticated;

comment on table public.deals_deleted is
  'Bitrix24-ში წაშლილი გარიგებები, public.deals-იდან გადმოტანილი (ყველა სვეტი + archived_at). დაბრუნება: restore_archived_deals().';

-- deals-ის სვეტების სია ყოველ გამოძახებაზე იკითხება, ამიტომ deals-ში ახალი სვეტი ფუნქციას არ ტეხავს
-- (deals_deleted-ს ის ხელით უნდა დაემატოს; მანამდე ის სვეტი არქივში არ ჩაიწერება).
create or replace function public.archive_deleted_deals(p_ids bigint[])
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_cols text;
  v_n integer;
begin
  if coalesce(array_length(p_ids, 1), 0) = 0 then
    return 0;
  end if;
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
    into v_cols
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'deals'
    and exists (select 1 from information_schema.columns a
                where a.table_schema = 'public' and a.table_name = 'deals_deleted' and a.column_name = c.column_name);

  execute format(
    'insert into public.deals_deleted (%1$s, archived_at, archive_reason)
       select %1$s, now(), %2$L from public.deals where id = any($1)
     on conflict (id) do update set archived_at = excluded.archived_at',
    v_cols, 'bitrix_deleted') using p_ids;

  delete from public.deals where id = any(p_ids)
    and id in (select id from public.deals_deleted where id = any(p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $fn$;

create or replace function public.restore_archived_deals(p_ids bigint[] default null)
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_cols text;
  v_n integer;
begin
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
    into v_cols
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'deals'
    and exists (select 1 from information_schema.columns a
                where a.table_schema = 'public' and a.table_name = 'deals_deleted' and a.column_name = c.column_name);

  execute format(
    'insert into public.deals (%1$s)
       select %1$s from public.deals_deleted where ($1 is null or id = any($1))
     on conflict (id) do nothing',
    v_cols) using p_ids;
  get diagnostics v_n = row_count;
  delete from public.deals_deleted d
  where (p_ids is null or d.id = any(p_ids)) and exists (select 1 from public.deals x where x.id = d.id);
  return v_n;
end $fn$;

revoke all on function public.archive_deleted_deals(bigint[]) from public, anon, authenticated;
revoke all on function public.restore_archived_deals(bigint[]) from public, anon, authenticated;
grant execute on function public.archive_deleted_deals(bigint[]) to service_role;
grant execute on function public.restore_archived_deals(bigint[]) to service_role;
