-- Rollback for migrations/20261215220000_booking_notice_deals.sql (run by hand in the SQL editor).
-- The bell code before this change (restore commit) does not call the RPC, so roll the site back first.
drop function if exists public.booking_notice_deals();
