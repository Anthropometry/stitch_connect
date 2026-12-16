-- M10 measuring monitor (docs/specs/features/M10-measuring-monitor.md, AD-57).
-- One row per measuring attempt: outcome, a short reason code and the model version. No photo,
-- height, weight or measurement. Written only by the Worker (service role); read only as counts.

create table public.measure_events (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  user_id        uuid references public.profiles (id) on delete set null,
  outcome        text not null check (outcome in ('measured', 'retake', 'refused', 'failed')),
  reason         text check (reason ~ '^[a-zA-Z0-9_.-]{1,40}$'),
  engine_version text check (char_length(engine_version) between 1 and 80)
);
create index measure_events_at_idx on public.measure_events (at desc);
create index measure_events_user_idx on public.measure_events (user_id, at desc);
alter table public.measure_events enable row level security;
revoke all on public.measure_events from anon, authenticated;

create table public.measure_alerts (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  bad      integer not null,
  total    integer not null
);
alter table public.measure_alerts enable row level security;
revoke all on public.measure_alerts from anon, authenticated;

-- Suspension blocks every table (security phase B): the same restrictive rule on the new ones.
create policy active_account_only on public.measure_events as restrictive for all to authenticated
  using ((select public.is_active_user())) with check ((select public.is_active_user()));
create policy active_account_only on public.measure_alerts as restrictive for all to authenticated
  using ((select public.is_active_user())) with check ((select public.is_active_user()));

-- Records one attempt for a signed-in person (the Worker checks who they are first). Returns the
-- alert it raised, or nulls. Limit: 60 attempts an hour per person. Rows older than 90 days go.
create function public.record_measure_event(p_user uuid, p_outcome text, p_reason text, p_engine text)
returns table (alert boolean, bad integer, total integer)
language plpgsql security definer set search_path = ''
as $$
declare
  n_bad   integer;
  n_total integer;
begin
  if p_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_outcome is null or p_outcome not in ('measured', 'retake', 'refused', 'failed') then
    raise exception 'bad outcome' using errcode = '22023';
  end if;
  if p_reason is not null and p_reason !~ '^[a-zA-Z0-9_.-]{1,40}$' then raise exception 'bad reason' using errcode = '22023'; end if;
  if p_engine is not null and char_length(p_engine) not between 1 and 80 then raise exception 'bad engine' using errcode = '22023'; end if;
  if (select count(*) from public.measure_events where user_id = p_user and at > now() - interval '1 hour') >= 60 then
    raise exception 'too many' using errcode = '54000';
  end if;

  insert into public.measure_events (user_id, outcome, reason, engine_version) values (p_user, p_outcome, p_reason, p_engine);
  delete from public.measure_events where at < now() - interval '90 days';

  select count(*) filter (where e.outcome in ('refused', 'failed')), count(*)
    into n_bad, n_total
    from (select outcome from public.measure_events where at > now() - interval '24 hours' order by at desc, id desc limit 20) e;

  if n_total >= 10 and n_bad * 10 >= n_total * 3
     and not exists (select 1 from public.measure_alerts where at > now() - interval '6 hours') then
    insert into public.measure_alerts (bad, total) values (n_bad, n_total);
    return query select true, n_bad, n_total;
  else
    return query select false, n_bad, n_total;
  end if;
end;
$$;
revoke all on function public.record_measure_event(uuid, text, text, text) from public, anon, authenticated;

-- The Worker's list of who to tell about an alert.
create function public.admin_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$ select a.profile_id from public.admins a join public.profiles p on p.id = a.profile_id where p.suspended_at is null $$;
revoke all on function public.admin_ids() from public, anon, authenticated;

-- The Measuring tab: counts only.
create function public.admin_measuring() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  recent record;
begin
  perform public.need_admin();
  select count(*) filter (where e.outcome in ('refused', 'failed')) as bad, count(*) as total into recent
    from (select outcome from public.measure_events where at > now() - interval '24 hours' order by at desc, id desc limit 20) e;
  return jsonb_build_object(
    'attempts', (select count(*) from public.measure_events where at > now() - interval '7 days'),
    'measured', (select count(*) from public.measure_events where at > now() - interval '7 days' and outcome = 'measured'),
    'retake',   (select count(*) from public.measure_events where at > now() - interval '7 days' and outcome = 'retake'),
    'refused',  (select count(*) from public.measure_events where at > now() - interval '7 days' and outcome = 'refused'),
    'failed',   (select count(*) from public.measure_events where at > now() - interval '7 days' and outcome = 'failed'),
    'reasons', coalesce((
      select jsonb_agg(jsonb_build_object('reason', r.reason, 'count', r.n) order by r.n desc)
      from (select reason, count(*)::integer as n from public.measure_events
            where at > now() - interval '7 days' and outcome in ('refused', 'failed') and reason is not null
            group by reason order by count(*) desc limit 5) r), '[]'::jsonb),
    'recent_bad', recent.bad,
    'recent_total', recent.total,
    'sets', (select count(*) from public.measurements where source = 'camera' and created_at > now() - interval '7 days'),
    'sets_corrected', (select count(*) from public.measurements where source = 'camera' and created_at > now() - interval '7 days'
                         and jsonb_array_length(coalesce(capture -> 'edited', '[]'::jsonb)) > 0),
    'corrected', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'count', c.n) order by c.n desc)
      from (select x.code, count(*)::integer as n
            from public.measurements m, jsonb_array_elements_text(coalesce(m.capture -> 'edited', '[]'::jsonb)) as x(code)
            where m.source = 'camera' and m.created_at > now() - interval '7 days'
            group by x.code order by count(*) desc limit 5) c), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object('at', a.at, 'bad', a.bad, 'total', a.total) order by a.at desc)
      from (select * from public.measure_alerts order by at desc limit 5) a), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_measuring() from public, anon;
grant execute on function public.admin_measuring() to authenticated;
