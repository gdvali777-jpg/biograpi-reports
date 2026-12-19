-- რეპორტების გამოყენების აღრიცხვა (19.12.2026, გაგას დასტურით).
-- ვინ რომელ რეპორტს (გვერდის მისამართს, მაგ. /sales/funnel) ხსნის და როდის. მხოლოდ მისამართი და დრო —
-- ფილტრები, მონაცემები და IP არ ინახება. ერთი და იგივე გვერდი ერთ მომხმარებელზე 10 წუთში ერთხელ ითვლება.
-- ჩანაწერს ვერავინ ცვლის ან შლის აპიდან; ნახვა მხოლოდ ადმინს (report_usage). 400 დღეზე ძველი ჩანაწერი იშლება.
-- Rollback: supabase/rollback/20261219140000_rollback.sql

create table if not exists public.report_views (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  path text not null check (char_length(path) between 1 and 120),
  viewed_at timestamptz not null default now()
);
create index if not exists report_views_viewed_at_idx on public.report_views (viewed_at desc);
create index if not exists report_views_user_path_idx on public.report_views (user_id, path, viewed_at desc);
alter table public.report_views enable row level security;
revoke all on table public.report_views from anon, authenticated;
revoke all on sequence public.report_views_id_seq from anon, authenticated;

create or replace function public.log_report_view(p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select public.is_active_user()) then return; end if;
  if p_path is null or p_path !~ '^/[a-z0-9_/-]{0,100}$' then return; end if;
  if exists (select 1 from public.report_views v
              where v.user_id = v_uid and v.path = p_path and v.viewed_at > now() - interval '10 minutes') then
    return;
  end if;
  insert into public.report_views(user_id, path) values (v_uid, p_path);
end $$;

revoke all on function public.log_report_view(text) from public, anon;
grant execute on function public.log_report_view(text) to authenticated;

create or replace function public.report_usage(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_from timestamptz;
begin
  if not (select public.is_admin()) then
    raise exception 'წვდომა აკრძალულია' using errcode = '42501';
  end if;
  v_from := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 400)));
  return jsonb_build_object(
    'days', greatest(1, least(coalesce(p_days, 30), 400)),
    'since', (select min(viewed_at) from public.report_views),
    'by_path', coalesce((
      select jsonb_agg(jsonb_build_object('path', x.path, 'views', x.views, 'users', x.users, 'last', x.last) order by x.views desc, x.path)
      from (select v.path, count(*) as views, count(distinct v.user_id) as users, max(v.viewed_at) as last
              from public.report_views v where v.viewed_at >= v_from group by v.path) x), '[]'::jsonb),
    'by_user', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.id, 'name', coalesce(nullif(p.full_name, ''), p.email), 'email', p.email,
                                          'active', p.active, 'views', coalesce(u.views, 0), 'last', u.last, 'top', u.top)
                       order by coalesce(u.views, 0) desc, coalesce(nullif(p.full_name, ''), p.email))
      from public.profiles p
      left join lateral (
        select count(*) as views, max(v.viewed_at) as last,
               (select v2.path from public.report_views v2 where v2.user_id = p.id and v2.viewed_at >= v_from
                 group by v2.path order by count(*) desc, v2.path limit 1) as top
        from public.report_views v where v.user_id = p.id and v.viewed_at >= v_from) u on true), '[]'::jsonb)
  );
end $$;

revoke all on function public.report_usage(int) from public, anon;
grant execute on function public.report_usage(int) to authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'report-views-cleanup';
select cron.schedule('report-views-cleanup', '40 1 * * 0', $cron$delete from public.report_views where viewed_at < now() - interval '400 days'$cron$);
