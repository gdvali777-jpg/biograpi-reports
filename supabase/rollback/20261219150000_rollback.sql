-- Rollback 20261219150000_admin_audit (ჟურნალი იშლება: ჯერ საჭიროების შემთხვევაში CSV-ში გადმოწერე).
drop trigger if exists profiles_audit_direct on public.profiles;
drop function if exists public.profiles_audit_direct();
drop function if exists public.sync_health();
drop function if exists public.admin_audit_list(int, bigint);
drop trigger if exists admin_audit_append_only on public.admin_audit;
drop function if exists public.admin_audit_append_only();
drop table if exists public.admin_audit;
delete from supabase_migrations.schema_migrations where version = '20261219150000';
