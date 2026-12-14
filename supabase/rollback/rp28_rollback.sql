-- RP-28 rollback. Not a migration: do not move this file under supabase/migrations.
-- Restores anon grants and postgres default EXECUTE for public.
-- Requires PostgreSQL 17 (MAINTAIN).

grant select, insert, update, delete, truncate, references, trigger, maintain
  on table public.profiles to anon;

grant maintain on table public.deals to anon;

grant insert, update, delete, truncate, references, trigger, maintain on table
  public.modules,
  public.app_settings,
  public.holidays,
  public.bx_stages,
  public.bx_users,
  public.bx_sources,
  public.bx_fields,
  public.bx_field_map,
  public.deal_stage_history,
  public.deal_products,
  public.sync_state,
  public.sync_runs,
  public.deal_tasks,
  public.booking_sla_notification_reads
to anon;

grant usage, select, update on sequence
  public.sync_runs_id_seq,
  public.digital_sales_snapshots_id_seq,
  public.digital_sales_snapshot_deltas_id_seq
to anon;

alter default privileges for role postgres in schema public grant all on tables to anon;
alter default privileges for role postgres in schema public grant all on sequences to anon;
alter default privileges for role postgres in schema public grant all on functions to anon;
alter default privileges for role postgres in schema public grant execute on functions to public;
