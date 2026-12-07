-- RLS-ის სიჩქარე: ფუნქცია ერთხელ შესრულდეს მთელ მოთხოვნაზე (initPlan) და არა ყოველ სტრიქონზე.
do $$
declare t text;
begin
  foreach t in array array['bx_stages','bx_users','bx_sources','deals','deal_stage_history','deal_products']
  loop
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.has_module(''sales'')))', t||'_read', t);
  end loop;
end $$;

drop policy if exists bx_field_map_read on public.bx_field_map;
create policy bx_field_map_read on public.bx_field_map for select to authenticated using ((select public.has_module('sales')));
drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select to authenticated using ((select public.is_active_user()));
drop policy if exists holidays_read on public.holidays;
create policy holidays_read on public.holidays for select to authenticated using ((select public.is_active_user()));
