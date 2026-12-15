-- Rollback for migrations/20261215200100_archive_deleted_deals.sql
-- Not a migration: run by hand in the Supabase SQL editor.
-- 1) Moves every archived deal back into public.deals (nothing is lost).
-- 2) Removes the archive table and functions. bitrix-sync then skips the weekly check by itself.

select public.restore_archived_deals(null);

drop function if exists public.archive_deleted_deals(bigint[]);
drop function if exists public.restore_archived_deals(bigint[]);
drop table if exists public.deals_deleted;
