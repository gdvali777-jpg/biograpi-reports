-- Rollback for 20261218230000_price_check_tables.sql. Not a migration: do not move under supabase/migrations.
-- Run the step-2 rollback first if the report RPC exists. The sync writes into these tables only; dropping them
-- makes the "prices" pass record an error in sync_state 'price_check' and nothing else.
drop table if exists public.site_apartments;
drop table if exists public.bx_catalog;
