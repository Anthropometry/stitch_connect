-- Security review 2026-12-11, Phase A (finding 5): a failed sign-in is counted in one database step.
-- Before, the Worker read the counter and wrote it back, so attempts that overlapped could count once.
-- Now the add and the lock happen together, so every failed attempt counts. Server only (service role).

create function public.login_guard_fail(p_key text, p_lock_after integer, p_base_minutes integer, p_now timestamptz)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  if p_key is null or char_length(p_key) not between 1 and 200 or p_lock_after < 1 or p_base_minutes < 1 then
    raise exception 'bad input' using errcode = '22023';
  end if;
  insert into public.login_guard as g (key, failures, updated_at) values (p_key, 1, p_now)
  on conflict (key) do update set failures = g.failures + 1, updated_at = p_now
  returning g.failures into n;
  -- From the lock limit on, locked for base, then double each time, at most one day.
  if n >= p_lock_after then
    update public.login_guard
    set locked_until = p_now + make_interval(mins => least(1440, p_base_minutes * power(2, least(n - p_lock_after, 20)))::integer)
    where key = p_key;
  end if;
  return n;
end;
$$;

revoke all on function public.login_guard_fail(text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.login_guard_fail(text, integer, integer, timestamptz) to service_role;

-- Security review 2026-12-11, Phase A (finding 8): order notifications follow the person's
-- "show message text on the lock screen" choice. With it off, the notice gives no order status or
-- garment. The function now also returns that choice.
drop function public.order_push_target(uuid);
create function public.order_push_target(p_order uuid)
returns table (recipient uuid, conversation_id uuid, workshop text, status text, what text, ui_language text, preview boolean)
language sql stable security definer set search_path = ''
as $$
  select o.client_id, c.id, coalesce(nullif(t.workshop_name, ''), tp.name), o.status,
         coalesce(o.details ->> 'what', ''), r.ui_language, r.notify_preview
  from public.orders o
  join public.profiles r on r.id = o.client_id
  join public.profiles tp on tp.id = o.tailor_id
  left join public.tailor_profiles t on t.profile_id = o.tailor_id
  left join public.conversations c on c.client_id = o.client_id and c.tailor_id = o.tailor_id
  where o.id = p_order and o.shown_to_client
$$;
revoke all on function public.order_push_target(uuid) from public, anon, authenticated;
grant execute on function public.order_push_target(uuid) to service_role;

-- Security review 2026-12-11, Phase A (finding 8; owner: "Remove the numbers"): "Download my data" no
-- longer includes walk-in clients' phone numbers, as its rule says (no other person's number; other
-- people by name only). Otherwise unchanged from M6.
create or replace function public.export_user_data(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if uid is null then raise exception 'no user' using errcode = '22023'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'id' - 'avatar_file' - 'tone' - 'suspended_reason' from public.profiles p where p.id = uid),
    'workshop', (select to_jsonb(t) - 'profile_id' - 'cover_file' from public.tailor_profiles t where t.profile_id = uid),
    'pieces', coalesce((select jsonb_agg(jsonb_build_object(
        'shelf', pc.shelf, 'garment_type', pc.garment_type, 'name', pc.name, 'description', pc.description,
        'price', pc.price, 'currency', pc.currency, 'price_unit', pc.price_unit, 'status', pc.status,
        'sizes', (select coalesce(jsonb_agg(jsonb_build_object('size', s.size, 'sold', s.sold)), '[]') from public.piece_sizes s where s.piece_id = pc.id),
        'created_at', pc.created_at) order by pc.created_at)
      from public.pieces pc where pc.tailor_id = uid and pc.status <> 'removed'), '[]'),
    'measurement_sets', coalesce((select jsonb_agg(jsonb_build_object(
        'label', m.label, 'set_kind', m.set_kind, 'source', m.source, 'height_cm', m.height_cm, 'weight_kg', m.weight_kg,
        'values', m."values", 'notes', m.notes, 'engine', m.engine_id, 'created_at', m.created_at,
        'taken_by', (select name from public.profiles where id = m.taken_by),
        'shared_with', (select coalesce(jsonb_agg(t.workshop_name), '[]') from public.measurement_shares sh
                        join public.tailor_profiles t on t.profile_id = sh.tailor_id
                        where sh.measurement_id = m.id and sh.revoked_at is null)) order by m.created_at)
      from public.measurements m where m.owner_id = uid), '[]'),
    'walk_in_clients', coalesce((select jsonb_agg(jsonb_build_object(
        'name', w.name, 'gender_set', w.gender_set, 'minor', w.minor, 'created_at', w.created_at,
        'measurement_sets', (select coalesce(jsonb_agg(jsonb_build_object('label', m.label, 'values', m."values",
            'height_cm', m.height_cm, 'created_at', m.created_at)), '[]') from public.measurements m where m.walk_in_id = w.id))
        order by w.created_at)
      from public.walk_in_clients w where w.tailor_id = uid), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'as', case when o.tailor_id = uid then 'tailor' else 'client' end,
        'with', case when o.tailor_id = uid then coalesce((select name from public.profiles where id = o.client_id),
                                                          (select name from public.walk_in_clients where id = o.walk_in_id))
                     else (select workshop_name from public.tailor_profiles where profile_id = o.tailor_id) end,
        'status', o.status, 'deadline', o.deadline, 'price_agreed', o.price_agreed, 'deposit_paid', o.deposit_paid,
        'currency', o.currency, 'details', o.details, 'created_at', o.created_at) order by o.created_at)
      from public.orders o where o.tailor_id = uid or (o.client_id = uid and o.shown_to_client)), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object(
        'to', coalesce((select name from public.profiles where id = case when c.client_id = uid then c.tailor_id else c.client_id end), 'Deleted user'),
        'kind', m.kind, 'text', m.body, 'file_name', m.file_name, 'sent_at', m.created_at) order by m.created_at)
      from public.messages m join public.conversations c on c.id = m.conversation_id
      where m.sender_id = uid and m.deleted_at is null), '[]'),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'version', c.version, 'granted_at', c.granted_at)
        order by c.granted_at) from public.consents c where c.profile_id = uid), '[]'),
    'blocked', coalesce((select jsonb_agg(p.name) from public.blocks b join public.profiles p on p.id = b.blocked_id
      where b.blocker_id = uid), '[]')
  );
end;
$$;

-- Research photo file names now end in a random part (front-<16 hex>.jpg), so a refused duplicate
-- upload can be cleaned up without touching the accepted file. Old names stay valid.
alter table public.research_photos drop constraint research_photos_key_check;
alter table public.research_photos add constraint research_photos_key_check
  check (key ~ '^research/[0-9a-f-]{36}/(front|side|back)(-[0-9a-f]{16})?\.jpg$');
