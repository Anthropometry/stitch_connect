-- M4c order flow (owner decisions 2026-12-08, M4 spec change history):
--   1. "Create order" opens a form; the order is created only on "Save order", with the price and
--      deposit typed in the form. What the tailor saves there counts as edited, so a later summary
--      never overwrites it.
--   2. A tailor may delete an order only while it is at the first step ("To do"); after that, only
--      Cancel, so the client's history stays true.

drop function public.create_order(uuid, uuid, jsonb, date);

create function public.create_order(
  p_client uuid, p_walk_in uuid, p_details jsonb, p_deadline date, p_price bigint default null, p_deposit bigint default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  client uuid := p_client;
  w      public.walk_in_clients;
  d      jsonb := public.clean_details(p_details);
  mark   text[];
  oid    uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid and is_tailor) then
    raise exception 'tailors only' using errcode = '42501';
  end if;
  if (p_client is null) = (p_walk_in is null) then raise exception 'bad client' using errcode = '22023'; end if;
  if p_walk_in is not null then
    select * into w from public.walk_in_clients where id = p_walk_in and tailor_id = uid;
    if w.id is null then raise exception 'not your client' using errcode = '42501'; end if;
    client := w.linked_profile_id;
  elsif not public.is_client_of(uid, p_client) then
    raise exception 'not your client' using errcode = '42501';
  end if;
  if (select count(*) from public.orders where tailor_id = uid and created_at > now() - interval '1 day') >= 100 then
    raise exception 'too many orders' using errcode = '54000';
  end if;
  if p_deadline is not null and (p_deadline < current_date - 365 or p_deadline > current_date + 730) then
    raise exception 'bad deadline' using errcode = '22023';
  end if;
  if p_price is not null and p_price not between 0 and 1000000000 or p_deposit is not null and p_deposit not between 0 and 1000000000
     or (p_price is not null and p_deposit is not null and p_deposit > p_price) then
    raise exception 'bad amount' using errcode = '22023';
  end if;
  select coalesce(array_agg(k), '{}') into mark from jsonb_object_keys(d) k where k <> 'asked';
  if p_deadline is not null then mark := mark || 'deadline'::text; end if;
  insert into public.orders (tailor_id, client_id, walk_in_id, details, deadline, price_agreed, deposit_paid, edited)
  values (uid, client, p_walk_in, d, p_deadline, p_price, p_deposit, mark)
  returning id into oid;
  return oid;
end;
$$;

create function public.delete_order(p_order uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order and tailor_id = auth.uid();
  if o.id is null then raise exception 'not your order' using errcode = '42501'; end if;
  if o.status <> 'new' then raise exception 'order started' using errcode = '22023'; end if;
  delete from public.orders where id = p_order;
  -- Fittings and reference pictures go with it (on delete cascade). The client's screen updates.
  if o.shown_to_client and o.client_id is not null then perform public.touch_pair(o.client_id, o.tailor_id); end if;
end;
$$;

revoke all on function public.create_order(uuid, uuid, jsonb, date, bigint, bigint) from public, anon;
revoke all on function public.delete_order(uuid) from public, anon;
grant execute on function public.create_order(uuid, uuid, jsonb, date, bigint, bigint) to authenticated;
grant execute on function public.delete_order(uuid) to authenticated;
