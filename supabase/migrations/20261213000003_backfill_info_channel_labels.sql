-- info_channel ინახავდა Bitrix-ის enumeration ID-ს (424, 2057, …), channel კი უკვე ლეიბლს.
-- მიზეზი: deals_set_contract_dates raw->>UF_CRM_1684838976302-ს წერდა სვეტში მას შემდეგ,
-- რაც bitrix-sync-მა ID ლეიბლად უკვე გარდაქმნა. channel-ს ტრიგერი არ ეხება, ამიტომ ის სწორი იყო.
--
-- bx_fields.items არის crm.deal.fields-ის enumeration: [{ID,VALUE}] ან ობიექტი {"424":"FB"}.
-- ცარიელი ან მხოლოდ გამოტოვება → NULL. უკვე ლეიბლი და უცნობი კოდი უცვლელია. განმეორებით გაშვება უსაფრთხოა.
-- სვეტი, ხედვა და არსებული grant არ იცვლება.

create or replace function public.bx_enum_pick(p_items jsonb, p_id text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  with pairs as (
    select id, label
    from (
      select btrim(coalesce(item->>'ID', item->>'id')) as id,
             btrim(coalesce(item->>'VALUE', item->>'value')) as label
      from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) item
      union all
      select btrim(coalesce(
               case when jsonb_typeof(val) = 'object' then coalesce(val->>'ID', val->>'id') end,
               key
             )) as id,
             btrim(case
               when jsonb_typeof(val) = 'object' then coalesce(val->>'VALUE', val->>'value')
               else val #>> '{}'
             end) as label
      from jsonb_each(case when jsonb_typeof(p_items) = 'object' then p_items else '{}'::jsonb end) as e(key, val)
    ) raw
    where coalesce(id, '') <> '' and coalesce(label, '') <> ''
  )
  select label
  from (
    select label, 0 as pref from pairs where label = btrim(p_id)
    union all
    select label, 1 as pref from pairs where id = btrim(p_id)
  ) hit
  order by pref
  limit 1;
$$;

create or replace function public.bx_enum_label(p_code text, p_value text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  items jsonb;
  trimmed text;
  parsed jsonb;
  elem jsonb;
  token text;
  mapped text;
  labels text[] := array[]::text[];
begin
  if p_value is null then
    return null;
  end if;
  trimmed := btrim(p_value);
  if trimmed = '' then
    return null;
  end if;

  begin
    select f.items into items from public.bx_fields f where f.code = p_code;
    if items is not null and jsonb_typeof(items) = 'string' then
      items := (items #>> '{}')::jsonb;
    end if;

    if left(trimmed, 1) = '[' and right(trimmed, 1) = ']' then
      parsed := trimmed::jsonb;
      if jsonb_typeof(parsed) = 'array' then
        for elem in select value from jsonb_array_elements(parsed)
        loop
          if jsonb_typeof(elem) = 'object' then
            token := btrim(coalesce(elem->>'ID', elem->>'id', elem->>'VALUE', elem->>'value', ''));
          elsif jsonb_typeof(elem) = 'null' then
            token := '';
          else
            token := btrim(coalesce(elem #>> '{}', ''));
          end if;
          if token = '' then
            continue;
          end if;
          mapped := public.bx_enum_pick(items, token);
          labels := array_append(labels, coalesce(mapped, token));
        end loop;
        if coalesce(array_length(labels, 1), 0) = 0 then
          return null;
        end if;
        return array_to_string(labels, ', ');
      end if;
    end if;

    mapped := public.bx_enum_pick(items, trimmed);
    return coalesce(mapped, trimmed);
  exception when others then
    return trimmed;
  end;
end;
$$;

comment on function public.bx_enum_label(text, text) is
  'Bitrix enumeration ID → bx_fields.items ლეიბლი. ცარიელი NULL-ია, უცნობი კოდი და უკვე ლეიბლი უცვლელია.';

revoke all on function public.bx_enum_pick(jsonb, text) from public, anon;
revoke all on function public.bx_enum_label(text, text) from public, anon;
grant execute on function public.bx_enum_pick(jsonb, text) to authenticated, service_role;
grant execute on function public.bx_enum_label(text, text) to authenticated, service_role;

-- შემდეგი სინქი და set_booking_comment აღარ დააბრუნებს ნედლ ID-ს info_channel-ში.
create or replace function public.deals_set_contract_dates() returns trigger
language plpgsql set search_path = public as $$
declare
  c1 text; c2 text;
  k_personal text; k_info text; k_comm text; k_changed text; k_ctype text;
  k_cdate text; k_ptype text; k_cantype text; k_penalty text; k_ccomm text;
  k_apt text; k_sqm text; k_price text; k_reserve text;
  st_name text; st_grp text;
begin
  if new.raw is not null then
    select field_code into c1 from bx_field_map where key = 'contract_date';
    select field_code into c2 from bx_field_map where key = 'contract_cancel_date';
    select field_code into k_personal from bx_field_map where key = 'personal_id';
    select field_code into k_info from bx_field_map where key = 'info_channel';
    select field_code into k_comm from bx_field_map where key = 'commission';
    select field_code into k_changed from bx_field_map where key = 'changed_deal_id';
    select field_code into k_ctype from bx_field_map where key = 'change_type';
    select field_code into k_cdate from bx_field_map where key = 'change_date';
    select field_code into k_ptype from bx_field_map where key = 'product_type';
    select field_code into k_cantype from bx_field_map where key = 'cancel_type';
    select field_code into k_penalty from bx_field_map where key = 'cancel_penalty';
    select field_code into k_ccomm from bx_field_map where key = 'cancel_commission';
    select field_code into k_apt from bx_field_map where key = 'apartment';
    select field_code into k_sqm from bx_field_map where key = 'sq_m';
    select field_code into k_price from bx_field_map where key = 'price';
    select field_code into k_reserve from bx_field_map where key = 'reservation_deadline';

    new.contract_date := case when c1 is null then new.contract_date else public.bx_date(new.raw->>c1) end;
    new.contract_cancel_date := case when c2 is null then new.contract_cancel_date else public.bx_date(new.raw->>c2) end;
    if k_personal is not null then new.personal_id := nullif(btrim(new.raw->>k_personal), ''); end if;
    if k_info is not null then new.info_channel := public.bx_enum_label(k_info, new.raw->>k_info); end if;
    if k_comm is not null then new.commission := public.bx_num(new.raw->>k_comm); end if;
    if k_changed is not null then new.changed_deal_id := public.normalize_changed_deal(new.raw->>k_changed); end if;
    if k_ctype is not null then new.change_type := nullif(btrim(new.raw->>k_ctype), ''); end if;
    if k_cdate is not null then new.change_date := public.bx_date(new.raw->>k_cdate); end if;
    if k_ptype is not null and new.product_type is null then new.product_type := nullif(btrim(new.raw->>k_ptype), ''); end if;
    if k_cantype is not null and new.cancel_type is null then new.cancel_type := nullif(btrim(new.raw->>k_cantype), ''); end if;
    if k_penalty is not null then new.cancel_penalty := public.bx_num(new.raw->>k_penalty); end if;
    if k_ccomm is not null then new.cancel_commission := public.bx_num(new.raw->>k_ccomm); end if;
    if k_apt is not null then new.apartment := nullif(btrim(new.raw->>k_apt), ''); end if;
    if k_sqm is not null then new.sq_m := public.bx_num(new.raw->>k_sqm); end if;
    if k_price is not null then new.price := public.bx_num(new.raw->>k_price); end if;
    if k_reserve is not null then new.reservation_deadline := public.bx_date(new.raw->>k_reserve); end if;
  end if;

  new.changed_deal_id := public.normalize_changed_deal(new.changed_deal_id);
  new.apartment := coalesce(new.apartment, new.apartment_no);
  new.sq_m := coalesce(new.sq_m, new.area);
  new.price := coalesce(new.price, new.total_price, new.amount);
  new.info_channel := coalesce(new.info_channel, new.channel);

  select name, grp into st_name, st_grp from bx_stages where id = new.stage_id;
  new.deal_type := public.classify_deal_type(
    new.stage_id, st_name, st_grp, new.category_id, new.changed_deal_id, new.change_type
  );
  return new;
end $$;

-- მხოლოდ ის სტრიქონი, რომლის info_channel ჯერ ლეიბლი არ არის (ID, გამოტოვება, JSON-მასივი).
with resolved as (
  select d.id,
         public.bx_enum_label('UF_CRM_1684838976302', d.info_channel) as label
  from public.deals d
  where d.info_channel is not null
)
update public.deals d
set info_channel = resolved.label
from resolved
where d.id = resolved.id
  and d.info_channel is distinct from resolved.label;
