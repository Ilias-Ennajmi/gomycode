-- 8 to 8 : relais de 12 heures sur tapis.
-- Tout vit dans le schéma privé `e8to8`, qui n'est pas exposé par l'API
-- Supabase. La seule porte d'entrée est `public.e8to8_api`, qui exige la
-- clé applicative connue du seul serveur.
--
-- La base ne calcule aucun score : elle garde les équipes, les coureurs,
-- les réglages et le journal des actions de l'arbitre. Les distances sont
-- recalculées par l'application à partir du journal.

create schema if not exists e8to8;
revoke all on schema e8to8 from public, anon, authenticated;

create table e8to8.meta (
  id int primary key check (id = 1),
  app_key_hash text,
  admin_hash text,
  referee_hash text,
  version bigint not null default 1,
  settings jsonb not null default '{}'::jsonb
);
insert into e8to8.meta (id) values (1);

create table e8to8.docs (
  kind text not null check (kind in ('team', 'runner', 'media')),
  id text not null,
  doc jsonb not null,
  primary key (kind, id)
);

create table e8to8.actions (
  id text primary key,
  seq bigserial not null unique,
  at bigint not null,
  received_at bigint not null,
  actor text not null check (actor in ('admin', 'referee')),
  doc jsonb not null
);

create table e8to8.images (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('image/png', 'image/jpeg', 'image/webp')),
  bytes bytea not null check (octet_length(bytes) between 1 and 400000)
);

create table e8to8.rate_events (
  key text not null,
  at timestamptz not null default now()
);
create index rate_events_idx on e8to8.rate_events (key, at);

alter table e8to8.meta enable row level security;
alter table e8to8.docs enable row level security;
alter table e8to8.actions enable row level security;
alter table e8to8.images enable row level security;
alter table e8to8.rate_events enable row level security;

-- ------------------------------------------------------------ fonctions

create function e8to8.bump()
returns bigint language sql security definer set search_path = '' as $$
  update e8to8.meta set version = version + 1 where id = 1 returning version;
$$;

create function e8to8.now_ms()
returns bigint language sql security definer set search_path = '' as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

create function e8to8.load(a jsonb)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'version', m.version,
    'settings', m.settings,
    'teams', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'team'), '[]'::jsonb),
    'runners', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'runner'), '[]'::jsonb),
    'media', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'media'), '[]'::jsonb),
    'actions', coalesce((
      select jsonb_agg(x.doc || jsonb_build_object('id', x.id, 'seq', x.seq, 'at', x.at, 'receivedAt', x.received_at, 'actor', x.actor) order by x.seq)
      from e8to8.actions x), '[]'::jsonb)
  )
  from e8to8.meta m where m.id = 1;
$$;

-- Ajoute des actions au journal. Une action déjà connue est ignorée :
-- la tablette peut renvoyer sans risque après une coupure.
create function e8to8.append(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  stored jsonb := '[]'::jsonb;
  v bigint;
  n int;
begin
  if a->>'actor' not in ('admin', 'referee') then raise exception 'bad actor'; end if;
  for item in select * from jsonb_array_elements(coalesce(a->'actions', '[]'::jsonb)) loop
    insert into e8to8.actions (id, at, received_at, actor, doc)
    values (item->>'id', (item->>'at')::bigint, e8to8.now_ms(), a->>'actor', item - 'id' - 'at' - 'seq' - 'receivedAt' - 'actor')
    on conflict (id) do nothing;
    get diagnostics n = row_count;
    if n = 1 then stored := stored || jsonb_build_array(item->>'id'); end if;
  end loop;
  if jsonb_array_length(stored) > 0 then
    v := e8to8.bump();
  else
    select version into v from e8to8.meta where id = 1;
  end if;
  return jsonb_build_object('version', v, 'stored', stored);
end $$;

create function e8to8.save_settings(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update e8to8.meta set settings = settings || coalesce(a->'patch', '{}'::jsonb) where id = 1;
  perform e8to8.bump();
  return '{}'::jsonb;
end $$;

create function e8to8.save_doc(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  insert into e8to8.docs (kind, id, doc) values (a->>'kind', a->>'id', a->'doc')
  on conflict (kind, id) do update set doc = excluded.doc;
  perform e8to8.bump();
  return '{}'::jsonb;
end $$;

-- Une équipe ou un coureur déjà cité dans le journal est archivé, jamais supprimé :
-- ses kilomètres doivent rester attribués à quelqu'un.
create function e8to8.remove(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k text := a->>'kind';
  i text := a->>'id';
  used boolean;
begin
  if k = 'media' then
    delete from e8to8.docs where kind = 'media' and id = i;
  elsif k = 'runner' then
    select exists (select 1 from e8to8.actions where doc->>'runnerId' = i) into used;
    if used then
      update e8to8.docs set doc = doc || '{"archived": true}'::jsonb where kind = 'runner' and id = i;
    else
      delete from e8to8.docs where kind = 'runner' and id = i;
    end if;
  elsif k = 'team' then
    select exists (select 1 from e8to8.actions where doc->>'teamId' = i) into used;
    if used then
      update e8to8.docs set doc = doc || '{"archived": true}'::jsonb
      where (kind = 'team' and id = i) or (kind = 'runner' and doc->>'teamId' = i);
    else
      delete from e8to8.docs where (kind = 'team' and id = i) or (kind = 'runner' and doc->>'teamId' = i);
    end if;
  else
    raise exception 'bad kind';
  end if;
  perform e8to8.bump();
  return '{}'::jsonb;
end $$;

create function e8to8.put_image(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into e8to8.images (type, bytes) values (a->>'type', decode(a->>'base64', 'base64')) returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

create function e8to8.get_image(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  if a->>'id' !~ '^[0-9a-f-]{36}$' then return null; end if;
  select jsonb_build_object('type', type, 'base64', replace(encode(bytes, 'base64'), E'\n', '')) into r
  from e8to8.images where id = (a->>'id')::uuid;
  return r;
end $$;

-- Mot de passe du back-office ou code de l'arbitre. Huit essais ratés
-- depuis la même adresse bloquent les suivants pendant un quart d'heure.
create function e8to8.check_secret(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  h text;
  k text := 'secret:' || coalesce(a->>'ip_hash', '');
  fails int;
begin
  delete from e8to8.rate_events where at < now() - interval '1 day';
  select count(*) into fails from e8to8.rate_events where key = k and at > now() - interval '15 minutes';
  if fails >= 8 then return jsonb_build_object('result', 'rate'); end if;
  select case a->>'kind' when 'admin' then admin_hash when 'referee' then referee_hash end into h from e8to8.meta where id = 1;
  if h is not null and a->>'secret' is not null and extensions.crypt(a->>'secret', h) = h then
    return jsonb_build_object('result', 'ok');
  end if;
  insert into e8to8.rate_events (key) values (k);
  return jsonb_build_object('result', 'bad');
end $$;

create function e8to8.set_secret(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  h text := extensions.crypt(a->>'secret', extensions.gen_salt('bf', 10));
begin
  if length(coalesce(a->>'secret', '')) < 4 then raise exception 'secret too short'; end if;
  if a->>'kind' = 'admin' then update e8to8.meta set admin_hash = h where id = 1;
  elsif a->>'kind' = 'referee' then update e8to8.meta set referee_hash = h where id = 1;
  else raise exception 'bad kind';
  end if;
  return '{}'::jsonb;
end $$;

create function e8to8.wipe_race(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from e8to8.actions where true;
  perform e8to8.bump();
  return '{}'::jsonb;
end $$;

-- ------------------------------------------------------- porte d'entrée

create function public.e8to8_api(p_key text, p_fn text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  h text;
begin
  select app_key_hash into h from e8to8.meta where id = 1;
  if h is null or p_key is null
     or encode(sha256(convert_to(p_key, 'UTF8')), 'hex') <> h then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  case p_fn
    when 'version' then return (select to_jsonb(version) from e8to8.meta where id = 1);
    when 'load' then return e8to8.load(p_args);
    when 'append' then return e8to8.append(p_args);
    when 'save_settings' then return e8to8.save_settings(p_args);
    when 'save_doc' then return e8to8.save_doc(p_args);
    when 'remove' then return e8to8.remove(p_args);
    when 'put_image' then return e8to8.put_image(p_args);
    when 'get_image' then return e8to8.get_image(p_args);
    when 'check_secret' then return e8to8.check_secret(p_args);
    when 'set_secret' then return e8to8.set_secret(p_args);
    when 'wipe_race' then return e8to8.wipe_race(p_args);
    else raise exception 'unknown function %', p_fn;
  end case;
end $$;

revoke all on all functions in schema e8to8 from public, anon, authenticated;
revoke all on function public.e8to8_api(text, text, jsonb) from public, authenticated;
grant execute on function public.e8to8_api(text, text, jsonb) to anon;
