-- აბრუნებს is_admin()-ს aal2-ის მოთხოვნამდე (md5 a50392fe7b22795278219cfc84db8beb).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
 select exists (
 select 1 from public.profiles p
 where p.id = auth.uid() and p.active
 and (p.role in ('super_admin','admin') or lower(p.email) = 'g.dvali@biograpi.ge')
 );
$function$;
delete from supabase_migrations.schema_migrations where version = '20261215230000';
