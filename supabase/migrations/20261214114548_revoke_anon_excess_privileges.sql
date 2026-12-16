-- RP-28: anon-ის ზედმეტი უფლებები public ცხრილებზე.
--
-- გამოსული UI (ლოგინი, პაროლის აღდგენა, auth confirm) მხოლოდ GoTrue-ს იძახებს.
-- public.profiles იკითხება მხოლოდ სესიის შემდეგ, ანუ authenticated როლით.
-- გამოსული კლიენტი SECURITY INVOKER RPC-ს არ იძახებს, ამიტომ ფუნქციების
-- EXECUTE არ იცვლება. authenticated და service_role არ იცვლება. RLS არ იცვლება.
--
-- REVOKE იდემპოტენტურია: რაც როლს არ აქვს, ჩამორთმევა შენიშვნაა, არა შეცდომა.
-- REVOKE ALL PostgreSQL 17-ზე MAINTAIN-საც ხსნის.

revoke all on table public.profiles from anon;
revoke all on table public.deals from anon;

-- დანარჩენ ცხრილებზე anon-ს ნაგულისხმევი ALL (arwdDxtm) რჩება და გამოსული UI
-- მათ არ იყენებს. SELECT რჩება. ჩაწერა და TRUNCATE (RLS-ს გვერდს უვლის) იხსნება.
revoke insert, update, delete, truncate, references, trigger on table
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
from anon;

-- MAINTAIN მხოლოდ PostgreSQL 17+-ზე არსებობს. სტრიქონი მანამდე არ პარსდება.
do $$
declare
  rel text;
begin
  if current_setting('server_version_num')::int < 170000 then
    return;
  end if;
  foreach rel in array array[
    'modules',
    'app_settings',
    'holidays',
    'bx_stages',
    'bx_users',
    'bx_sources',
    'bx_fields',
    'bx_field_map',
    'deal_stage_history',
    'deal_products',
    'sync_state',
    'sync_runs',
    'deal_tasks',
    'booking_sla_notification_reads'
  ]
  loop
    execute format('revoke maintain on table public.%I from anon', rel);
  end loop;
end $$;

-- სექვენსები. anon არ წერს ამ ცხრილებში (სინქი service_role-ით მიდის).
-- USAGE/SELECT/UPDATE ჩამოერთმევა. სხვა როლები არ იცვლება.
revoke all on sequence
  public.sync_runs_id_seq,
  public.digital_sales_snapshots_id_seq,
  public.digital_sales_snapshot_deltas_id_seq
from anon;

-- მომავალი ობიექტები: მხოლოდ postgres-ის ნაგულისხმევი უფლებები.
-- supabase_admin-ზე FOR ROLE არ იწერება — მისი მფლობელი არ ვართ.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke all on functions from anon;
-- PUBLIC-ის EXECUTE ახალ ფუნქციებზე გლობალური ნაგულისხმევია, არა სქემის.
-- სქემაზე მიბმული revoke მას არ ხსნის.
alter default privileges for role postgres revoke execute on functions from public;
