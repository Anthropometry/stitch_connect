-- M2 workshop and discovery (docs/specs/features/M2-workshop-discovery.md, AD-14, AD-33, P1, P6, P18-P21).
-- RLS stays default-deny. The public sees tailors only through public_tailors (no phone number).

-- 1. Uploaded public images (sc-public bucket). Rows are written by the Worker only.
create table public.files (
  id           uuid primary key default gen_random_uuid(),
  bucket       text not null default 'sc-public' check (bucket in ('sc-public')),
  key          text not null unique check (key ~ '^[a-z0-9]{32}\.(jpg|png|webp)$'),
  -- Null once the account is deleted; the daily clean-up then removes the file.
  owner_id     uuid references public.profiles (id) on delete set null,
  mime         text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  size         integer not null check (size between 1 and 8388608),
  created_at   timestamptz not null default now(),
  attached     boolean not null default false,
  -- Set when the file is replaced or its piece removed; the daily clean-up deletes it.
  delete_after timestamptz
);
create index files_owner_idx on public.files (owner_id, created_at desc);
alter table public.files enable row level security;
revoke all on public.files from anon, authenticated;
-- Only the id and key are readable, so pages can build image links. Attached files are public
-- (they are shown in the catalogue); unattached ones only to their owner.
grant select (id, key) on public.files to anon, authenticated;
create policy files_select_public on public.files
  for select to anon, authenticated using (attached or owner_id = (select auth.uid()));

-- Marks a newly attached file as in use and an abandoned one for deletion. A file can only be
-- attached by its owner and only once.
create function public.swap_file(p_old uuid, p_new uuid, p_owner uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_new is not distinct from p_old then return; end if;
  if p_new is not null then
    update public.files set attached = true, delete_after = null
      where id = p_new and owner_id = p_owner and not attached and delete_after is null;
    if not found then raise exception 'file not available' using errcode = '42501'; end if;
  end if;
  if p_old is not null then
    update public.files set delete_after = now() where id = p_old;
  end if;
end;
$$;
revoke all on function public.swap_file(uuid, uuid, uuid) from public;

-- 2. Each person's colour (the prototype's eight browns) and profile photo. The colour is set here,
-- at random, for existing and new accounts; users cannot change it.
create function public.random_tone() returns text
language sql volatile set search_path = ''
as $$
  select (array['#8a5a33', '#6e4b36', '#7a4a3a', '#8a6a48', '#7a4b2a', '#5a3e33', '#4b3329', '#866b4f'])[1 + floor(random() * 8)::int]
$$;

alter table public.profiles
  add column avatar_file uuid references public.files (id) on delete set null,
  add column tone text not null default public.random_tone()
    check (tone in ('#8a5a33', '#6e4b36', '#7a4a3a', '#8a6a48', '#7a4b2a', '#5a3e33', '#4b3329', '#866b4f'));
grant update (avatar_file) on public.profiles to authenticated;

alter table public.tailor_profiles
  add column cover_file uuid references public.files (id) on delete set null;
grant update (cover_file) on public.tailor_profiles to authenticated;

create function public.profiles_files() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.swap_file(old.avatar_file, new.avatar_file, new.id);
  return new;
end;
$$;
create trigger profiles_files before update of avatar_file on public.profiles
  for each row execute function public.profiles_files();

create function public.tailor_profiles_files() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.swap_file(old.cover_file, new.cover_file, new.profile_id);
  return new;
end;
$$;
create trigger tailor_profiles_files before update of cover_file on public.tailor_profiles
  for each row execute function public.tailor_profiles_files();

-- 3. Garment types (P20, owner answer Q6): kept in a table so the admin can add types later.
create table public.garment_types (
  id      text primary key check (id ~ '^[a-z_]{2,40}$'),
  name_en text not null check (char_length(name_en) between 1 and 60),
  name_fr text not null check (char_length(name_fr) between 1 and 60),
  sort    integer not null default 0,
  active  boolean not null default true
);
alter table public.garment_types enable row level security;
revoke all on public.garment_types from anon, authenticated;
grant select on public.garment_types to anon, authenticated;
create policy garment_types_select on public.garment_types
  for select to anon, authenticated using (active);

insert into public.garment_types (id, name_en, name_fr, sort) values
  ('dress',       'Dress or gown',             'Robe',                        1),
  ('top',         'Top or blouse',             'Haut ou chemisier',           2),
  ('shirt',       'Shirt',                     'Chemise',                     3),
  ('skirt',       'Skirt',                     'Jupe',                        4),
  ('trousers',    'Trousers',                  'Pantalon',                    5),
  ('shorts',      'Shorts',                    'Short',                       6),
  ('suit',        'Suit or jacket',            'Costume ou veste',            7),
  ('kaba',        'Kaba and slit',             'Kaba et slit',                8),
  ('agbada',      'Agbada, kaftan or boubou',  'Agbada, caftan ou boubou',    9),
  ('traditional', 'Traditional wear',          'Tenue traditionnelle',       10),
  ('bridal',      'Bridal',                    'Mariée',                     11),
  ('children',    'Children''s wear',          'Vêtements d''enfant',        12),
  ('uniform',     'Uniform',                   'Uniforme',                   13),
  ('nightwear',   'Nightwear',                 'Vêtements de nuit',          14);

-- Tailors' requests for a missing type (read by the admin in M6). At most 10 a day per tailor.
create table public.type_suggestions (
  id         uuid primary key default gen_random_uuid(),
  tailor_id  uuid not null default auth.uid() references public.tailor_profiles (profile_id) on delete cascade,
  text       text not null check (char_length(btrim(text)) between 1 and 60),
  created_at timestamptz not null default now()
);
alter table public.type_suggestions enable row level security;
revoke all on public.type_suggestions from anon, authenticated;
grant insert (text) on public.type_suggestions to authenticated;
create policy type_suggestions_insert_own on public.type_suggestions
  for insert to authenticated with check (tailor_id = (select auth.uid()));

create function public.type_suggestions_limit() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.type_suggestions
      where tailor_id = new.tailor_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'too many suggestions today' using errcode = '54000';
  end if;
  return new;
end;
$$;
create trigger type_suggestions_limit before insert on public.type_suggestions
  for each row execute function public.type_suggestions_limit();

-- 4. Pieces on the three shelves (FB-T2, P18): what I make, ready to buy, materials in stock.
create table public.pieces (
  id           uuid primary key default gen_random_uuid(),
  tailor_id    uuid not null default auth.uid() references public.tailor_profiles (profile_id) on delete cascade,
  shelf        text not null check (shelf in ('make', 'ready', 'material')),
  garment_type text references public.garment_types (id),
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  description  text not null default '' check (char_length(description) <= 600),
  -- Whole number in the shop's currency (owner answer Q9).
  price        integer check (price between 0 and 1000000000),
  currency     text check (currency ~ '^[A-Z]{3}$'),
  price_unit   text check (price_unit in ('yard', 'metre', 'piece')),
  -- Women's or men's chart for the sizes (ready to buy only, AD-33).
  size_chart   text check (size_chart in ('women', 'men')),
  photo_front  uuid references public.files (id) on delete set null,
  photo_back   uuid references public.files (id) on delete set null,
  tone         text not null default public.random_tone(),
  status       text not null default 'active' check (status in ('active', 'removed')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Clothing shelves need a garment type; materials have none (P20).
  constraint pieces_garment_type check ((shelf = 'material') = (garment_type is null)),
  -- Ready to buy needs a price; what I make has none; materials may have one, with a unit.
  constraint pieces_price_ready check (shelf <> 'ready' or price is not null),
  constraint pieces_price_make check (shelf <> 'make' or price is null),
  constraint pieces_price_unit check ((shelf = 'material' and price is not null) = (price_unit is not null)),
  constraint pieces_currency check ((price is null) = (currency is null)),
  constraint pieces_size_chart check ((shelf = 'ready') = (size_chart is not null)),
  -- Materials show a photo of the cloth (P18), front only.
  constraint pieces_material_photo check (shelf <> 'material' or status <> 'active' or photo_front is not null),
  constraint pieces_material_back check (shelf <> 'material' or photo_back is null)
);
create index pieces_tailor_idx on public.pieces (tailor_id, shelf, created_at desc) where status = 'active';
alter table public.pieces enable row level security;
revoke all on public.pieces from anon, authenticated;
grant select on public.pieces to anon, authenticated;
grant insert (shelf, garment_type, name, description, price, currency, price_unit, size_chart, photo_front, photo_back)
  on public.pieces to authenticated;
grant update (garment_type, name, description, price, currency, price_unit, size_chart, photo_front, photo_back, status)
  on public.pieces to authenticated;
create policy pieces_select_active on public.pieces
  for select to anon, authenticated using (status = 'active');
create policy pieces_select_own on public.pieces
  for select to authenticated using (tailor_id = (select auth.uid()));
create policy pieces_insert_own on public.pieces
  for insert to authenticated with check (tailor_id = (select auth.uid()) and status = 'active');
create policy pieces_update_own on public.pieces
  for update to authenticated using (tailor_id = (select auth.uid())) with check (tailor_id = (select auth.uid()));
create trigger pieces_touch_updated_at
  before update on public.pieces
  for each row execute function public.touch_updated_at();

create function public.pieces_files() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.swap_file(null, new.photo_front, new.tailor_id);
    perform public.swap_file(null, new.photo_back, new.tailor_id);
  elsif new.status = 'removed' and old.status = 'active' then
    -- Removing a piece releases its photos.
    if new.photo_front is distinct from old.photo_front or new.photo_back is distinct from old.photo_back then
      raise exception 'cannot change photos while removing' using errcode = '22023';
    end if;
    perform public.swap_file(old.photo_front, null, new.tailor_id);
    perform public.swap_file(old.photo_back, null, new.tailor_id);
  elsif old.status = 'removed' then
    raise exception 'piece removed' using errcode = '42501';
  else
    perform public.swap_file(old.photo_front, new.photo_front, new.tailor_id);
    perform public.swap_file(old.photo_back, new.photo_back, new.tailor_id);
  end if;
  return new;
end;
$$;
create trigger pieces_files before insert or update on public.pieces
  for each row execute function public.pieces_files();

-- 5. Sizes of ready-to-buy pieces (XS-XL, AD-33) and whether each is sold (P6).
create table public.piece_sizes (
  piece_id uuid not null references public.pieces (id) on delete cascade,
  size     text not null check (size in ('XS', 'S', 'M', 'L', 'XL')),
  sold     boolean not null default false,
  primary key (piece_id, size)
);
alter table public.piece_sizes enable row level security;
revoke all on public.piece_sizes from anon, authenticated;
grant select on public.piece_sizes to anon, authenticated;
grant insert (piece_id, size, sold), update (sold), delete on public.piece_sizes to authenticated;
create policy piece_sizes_select on public.piece_sizes
  for select to anon, authenticated using (exists (select 1 from public.pieces p where p.id = piece_id));
create policy piece_sizes_insert_own on public.piece_sizes
  for insert to authenticated with check (exists (
    select 1 from public.pieces p where p.id = piece_id and p.tailor_id = (select auth.uid()) and p.shelf = 'ready'));
create policy piece_sizes_update_own on public.piece_sizes
  for update to authenticated using (exists (
    select 1 from public.pieces p where p.id = piece_id and p.tailor_id = (select auth.uid())));
create policy piece_sizes_delete_own on public.piece_sizes
  for delete to authenticated using (exists (
    select 1 from public.pieces p where p.id = piece_id and p.tailor_id = (select auth.uid())));

-- An active ready-to-buy piece must have at least one size; checked at the end of the transaction.
create function public.check_piece_sizes(pid uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.pieces p where p.id = pid and p.shelf = 'ready' and p.status = 'active')
     and not exists (select 1 from public.piece_sizes s where s.piece_id = pid) then
    raise exception 'choose at least one size' using errcode = '23514';
  end if;
end;
$$;
create function public.pieces_need_size() returns trigger
language plpgsql security definer set search_path = ''
as $$ begin perform public.check_piece_sizes(new.id); return null; end; $$;
create function public.piece_sizes_need_size() returns trigger
language plpgsql security definer set search_path = ''
as $$ begin perform public.check_piece_sizes(old.piece_id); return null; end; $$;
revoke all on function public.check_piece_sizes(uuid) from public, anon, authenticated;
create constraint trigger pieces_need_size after insert or update on public.pieces
  deferrable initially deferred for each row execute function public.pieces_need_size();
create constraint trigger piece_sizes_need_size after delete on public.piece_sizes
  deferrable initially deferred for each row execute function public.piece_sizes_need_size();

-- Saves a piece and its sizes in one transaction (add and edit). Runs with the caller's rights,
-- so every RLS rule above still applies.
create function public.save_piece(
  p_id uuid, p_shelf text, p_garment_type text, p_name text, p_description text,
  p_price integer, p_currency text, p_price_unit text, p_size_chart text,
  p_photo_front uuid, p_photo_back uuid, p_sizes text[], p_sold text[]
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare pid uuid;
begin
  if p_id is null then
    insert into public.pieces (shelf, garment_type, name, description, price, currency, price_unit, size_chart, photo_front, photo_back)
    values (p_shelf, p_garment_type, btrim(p_name), coalesce(p_description, ''), p_price, p_currency, p_price_unit,
            p_size_chart, p_photo_front, p_photo_back)
    returning id into pid;
  else
    update public.pieces set garment_type = p_garment_type, name = btrim(p_name), description = coalesce(p_description, ''),
      price = p_price, currency = p_currency, price_unit = p_price_unit, size_chart = p_size_chart,
      photo_front = p_photo_front, photo_back = p_photo_back
    where id = p_id and status = 'active' and shelf = p_shelf
    returning id into pid;
    if pid is null then raise exception 'piece not found' using errcode = '42501'; end if;
  end if;
  delete from public.piece_sizes where piece_id = pid and size <> all (coalesce(p_sizes, '{}'));
  insert into public.piece_sizes (piece_id, size, sold)
    select pid, s, s = any (coalesce(p_sold, '{}')) from unnest(coalesce(p_sizes, '{}')) s
    on conflict (piece_id, size) do update set sold = excluded.sold;
  return pid;
end;
$$;
revoke all on function public.save_piece(uuid, text, text, text, text, integer, text, text, text, uuid, uuid, text[], text[]) from public;
grant execute on function public.save_piece(uuid, text, text, text, text, integer, text, text, text, uuid, uuid, text[], text[]) to authenticated;

-- 6. What the public sees of a tailor. No phone number (P1, owner answer Q2).
create view public.public_tailors as
  select t.profile_id as id, p.name, t.workshop_name, t.bio, t.specialties,
         t.country, t.region, t.city, t.area, p.tone,
         av.key as avatar_key, cv.key as cover_key, t.created_at as joined_at
  from public.tailor_profiles t
  join public.profiles p on p.id = t.profile_id
  left join public.files av on av.id = p.avatar_file
  left join public.files cv on cv.id = t.cover_file;
revoke all on public.public_tailors from anon, authenticated;
grant select on public.public_tailors to anon, authenticated;

-- Signed-in people may call a tailor (owner answer Q2). Visitors never get a number.
create function public.tailor_phone(p_tailor uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select p.phone from public.profiles p
  join public.tailor_profiles t on t.profile_id = p.id
  where p.id = p_tailor and auth.uid() is not null
$$;
revoke all on function public.tailor_phone(uuid) from public;
grant execute on function public.tailor_phone(uuid) to authenticated;

-- 7. Search (from 2 letters): pieces by name, description and garment type; tailors by name,
-- workshop, specialties and place (owner answer Q8). Ignores capitals and accents. At most 60.
create function public.fold(t text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select lower(translate(coalesce(t, ''),
    'àáâãäåāçćčèéêëēěìíîïīñńòóôõöøōùúûüūýÿžÀÁÂÃÄÅĀÇĆČÈÉÊËĒĚÌÍÎÏĪÑŃÒÓÔÕÖØŌÙÚÛÜŪÝŸŽ',
    'aaaaaaaccceeeeeeiiiiinnooooooouuuuuyyzAAAAAAACCCEEEEEEIIIIINNOOOOOOOUUUUUYYZ'))
$$;

create function public.search_catalogue(q text, p_countries text[] default '{}')
returns table (kind text, id uuid, tailor_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
declare
  needle text := public.fold(btrim(coalesce(q, '')));
  pat text;
begin
  if char_length(needle) < 2 or char_length(needle) > 60 then return; end if;
  pat := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    (select 'piece'::text, pc.id, pc.tailor_id
       from public.pieces pc
       left join public.garment_types g on g.id = pc.garment_type
      where pc.status = 'active'
        and (public.fold(pc.name) like pat or public.fold(pc.description) like pat
             or public.fold(g.name_en) like pat or public.fold(g.name_fr) like pat)
      order by pc.created_at desc
      limit 60)
    union all
    (select 'tailor'::text, t.profile_id, t.profile_id
       from public.tailor_profiles t
       join public.profiles p on p.id = t.profile_id
      where public.fold(t.workshop_name) like pat or public.fold(p.name) like pat
         or public.fold(array_to_string(t.specialties, ' ')) like pat
         or public.fold(t.city) like pat or public.fold(t.region) like pat or public.fold(t.area) like pat
         or t.country = any (coalesce(p_countries, '{}'))
      order by t.created_at desc
      limit 60);
end;
$$;
revoke all on function public.search_catalogue(text, text[]) from public;
grant execute on function public.search_catalogue(text, text[]) to anon, authenticated;

-- 8. Upload limits (server key only): bytes stored by a person, and uploads since a time.
create function public.file_usage(p_owner uuid, p_since timestamptz) returns table (bytes bigint, recent integer)
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(size), 0)::bigint, (count(*) filter (where created_at > p_since))::integer
  from public.files where owner_id = p_owner
$$;
revoke all on function public.file_usage(uuid, timestamptz) from public;
grant execute on function public.file_usage(uuid, timestamptz) to service_role;

-- 9. Daily clean-up (server key only): files to delete from storage. The Worker deletes each object,
-- then calls forget_files with the ids it removed.
create function public.files_to_delete(max_rows integer) returns table (id uuid, key text)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.key from public.files f
  where f.delete_after < now()
     or f.owner_id is null
     or (not f.attached and f.created_at < now() - interval '24 hours')
  order by f.created_at
  limit max_rows
$$;
create function public.forget_files(ids uuid[]) returns void
language sql security definer set search_path = ''
as $$ delete from public.files where id = any (ids) $$;
revoke all on function public.files_to_delete(integer) from public;
revoke all on function public.forget_files(uuid[]) from public;
grant execute on function public.files_to_delete(integer) to service_role;
grant execute on function public.forget_files(uuid[]) to service_role;
