-- ადმინის უფლება მხოლოდ ორსაფეხურიანი შესვლის (aal2) შემდეგ.
-- Rollback: supabase/rollback/20261215230000_rollback.sql
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.active
      and (p.role in ('super_admin','admin') or lower(p.email) = 'g.dvali@biograpi.ge')
  )
  and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$function$;
