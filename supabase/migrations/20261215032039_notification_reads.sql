-- RP-41: ნოტიფიკაციის წაკითხვის სტატუსი (წაუკითხავი / წაკითხული), თითო მომხმარებელზე.
-- დამატებითია. ძველი booking_sla_notification_reads ხელუხლებელია.
-- event_key = ტიპი:გარიგების_id:ჯავშნის_სერიის_დაწყების_დღე (თბილისი). პირადი მონაცემი არ ინახება.

create table if not exists public.notification_reads (
  user_id    uuid not null references auth.users (id) on delete cascade,
  event_key  text not null,
  read_at    timestamptz not null default now(),
  primary key (user_id, event_key),
  constraint notification_reads_key_format check (
    char_length(event_key) <= 120
    and event_key ~ '^[a-z][a-z0-9_]*(:[A-Za-z0-9_.-]+)+$'
  )
);

comment on table public.notification_reads is
  'ნოტიფიკაცია წაკითხულია, როცა ჩანაწერი არსებობს. გასაღები სტაბილურია: დღეების რაოდენობა მასში არ შედის.';

alter table public.notification_reads enable row level security;

drop policy if exists notification_reads_select on public.notification_reads;
create policy notification_reads_select on public.notification_reads
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists notification_reads_insert on public.notification_reads;
create policy notification_reads_insert on public.notification_reads
  for insert to authenticated with check (user_id = (select auth.uid()));

revoke all on table public.notification_reads from public, anon, authenticated;
grant select, insert on table public.notification_reads to authenticated;
grant select, insert, delete on table public.notification_reads to service_role;
