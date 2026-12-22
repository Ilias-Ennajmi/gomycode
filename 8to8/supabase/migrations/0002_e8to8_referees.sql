-- 8 to 8 — arbitres par tapis, relances, photos justificatives.
-- Migration additive : le code déployé avant elle continue de fonctionner.

alter table e8to8.docs drop constraint docs_kind_check;
alter table e8to8.docs add constraint docs_kind_check check (kind in ('team', 'runner', 'media', 'referee', 'nudge'));

create table e8to8.proofs (
  action_id text primary key,
  referee_id text,
  taken_at bigint not null,
  received_at bigint not null,
  type text not null check (type in ('image/png', 'image/jpeg', 'image/webp')),
  bytes bytea not null check (octet_length(bytes) between 1 and 400000)
);
alter table e8to8.proofs enable row level security;

create or replace function e8to8.load(a jsonb)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'version', m.version,
    'settings', m.settings,
    'teams', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'team'), '[]'::jsonb),
    'runners', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'runner'), '[]'::jsonb),
    'media', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'media'), '[]'::jsonb),
    'referees', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'referee'), '[]'::jsonb),
    'nudges', coalesce((select jsonb_agg(doc order by id) from e8to8.docs where kind = 'nudge'), '[]'::jsonb),
    'proofs', coalesce((
      select jsonb_agg(jsonb_build_object('actionId', p.action_id, 'refereeId', p.referee_id, 'takenAt', p.taken_at, 'receivedAt', p.received_at) order by p.received_at)
      from e8to8.proofs p), '[]'::jsonb),
    'actions', coalesce((
      select jsonb_agg(x.doc || jsonb_build_object('id', x.id, 'seq', x.seq, 'at', x.at, 'receivedAt', x.received_at, 'actor', x.actor) order by x.seq)
      from e8to8.actions x), '[]'::jsonb)
  )
  from e8to8.meta m where m.id = 1;
$$;

-- Un arbitre déjà cité dans le journal est désactivé, jamais supprimé : ses saisies gardent un auteur.
create or replace function e8to8.remove(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k text := a->>'kind';
  i text := a->>'id';
  used boolean;
begin
  if k = 'media' then
    delete from e8to8.docs where kind = 'media' and id = i;
  elsif k = 'referee' then
    select exists (select 1 from e8to8.actions where doc->>'refereeId' = i) into used;
    if used then
      update e8to8.docs set doc = doc || jsonb_build_object('active', false, 'deactivatedAt', e8to8.now_ms()) where kind = 'referee' and id = i;
    else
      delete from e8to8.docs where kind = 'referee' and id = i;
    end if;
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

-- Code personnel d'un arbitre. L'empreinte est calculée par l'application. Compteur d'essais séparé de
-- celui du back-office et plus large : douze arbitres partagent le Wi-Fi de la salle.
create function e8to8.check_referee(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k text := 'ref:' || coalesce(a->>'ip_hash', '');
  fails int;
  found text;
begin
  delete from e8to8.rate_events where at < now() - interval '1 day';
  select count(*) into fails from e8to8.rate_events where key = k and at > now() - interval '15 minutes';
  if fails >= 40 then return jsonb_build_object('result', 'rate'); end if;
  if length(coalesce(a->>'code_hash', '')) = 64 then
    select id into found from e8to8.docs
    where kind = 'referee' and doc->>'codeHash' = a->>'code_hash' and coalesce((doc->>'active')::boolean, false) limit 1;
  end if;
  if found is not null then return jsonb_build_object('result', 'ok', 'refereeId', found); end if;
  insert into e8to8.rate_events (key) values (k);
  return jsonb_build_object('result', 'bad');
end $$;

-- Photo justificative d'un relevé. Renvoyée deux fois, elle n'est gardée qu'une fois.
create function e8to8.put_proof(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into e8to8.proofs (action_id, referee_id, taken_at, received_at, type, bytes)
  values (a->>'actionId', a->>'refereeId', (a->>'takenAt')::bigint, e8to8.now_ms(), a->>'type', decode(a->>'base64', 'base64'))
  on conflict (action_id) do nothing;
  get diagnostics n = row_count;
  if n = 1 then perform e8to8.bump(); end if;
  return '{}'::jsonb;
end $$;

create function e8to8.get_proof(a jsonb)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('type', type, 'base64', replace(encode(bytes, 'base64'), E'\n', ''))
  from e8to8.proofs where action_id = a->>'actionId';
$$;

create or replace function e8to8.wipe_race(a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from e8to8.actions where true;
  delete from e8to8.proofs where true;
  delete from e8to8.docs where kind = 'nudge';
  perform e8to8.bump();
  return '{}'::jsonb;
end $$;

create or replace function public.e8to8_api(p_key text, p_fn text, p_args jsonb default '{}'::jsonb)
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
    when 'check_referee' then return e8to8.check_referee(p_args);
    when 'put_proof' then return e8to8.put_proof(p_args);
    when 'get_proof' then return e8to8.get_proof(p_args);
    else raise exception 'unknown function %', p_fn;
  end case;
end $$;

revoke all on all functions in schema e8to8 from public, anon, authenticated;
revoke all on function public.e8to8_api(text, text, jsonb) from public, authenticated;
grant execute on function public.e8to8_api(text, text, jsonb) to anon;
