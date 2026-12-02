#!/bin/bash
# Vérifie la migration sur une base Postgres locale.
# Usage : bash tests/db-check.sh   (crée puis remplace la base e8to8_test)
#   PSQL_ADMIN="psql -qAt -d postgres" pour choisir la connexion d'administration.
set -u
cd "$(dirname "$0")/.."
ADMIN=${PSQL_ADMIN:-"psql -qAt -d postgres"}
DB=e8to8_test
PSQL="${ADMIN% -d postgres} -d $DB"
q() { $PSQL -c "$1" 2>&1 | tail -1; }
# Sortie complète sur une ligne, pour chercher un message d'erreur.
qe() { $PSQL -c "$1" 2>&1 | tr '\n' ' '; }
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 : attendu $3, obtenu $2"; fail=1; fi; }

$ADMIN -c "drop database if exists $DB" >/dev/null 2>&1
$ADMIN -c "create database $DB" >/dev/null
# Comme sur Supabase : pgcrypto dans le schéma extensions, et les rôles de l'API.
$PSQL -c "create schema extensions; create extension pgcrypto schema extensions;" >/dev/null
$PSQL -c "do \$\$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end \$\$;" >/dev/null
$PSQL -v ON_ERROR_STOP=1 -f supabase/migrations/0001_e8to8_init.sql >/dev/null || { echo "FAIL la migration ne s'applique pas"; exit 1; }
$PSQL -c "update e8to8.meta set app_key_hash = encode(sha256(convert_to('cle-test', 'UTF8')), 'hex')" >/dev/null

api() { q "select public.e8to8_api('cle-test', '$1', '$2'::jsonb)"; }
apie() { qe "select public.e8to8_api('cle-test', '$1', '$2'::jsonb)"; }
act() { echo "{\"id\":\"$1\",\"at\":1000,\"device\":\"t1\",\"kind\":\"reading\",\"teamId\":\"A\",\"runnerId\":\"$2\",\"dam\":100}"; }

check "mauvaise clé refusée" "$(qe "select public.e8to8_api('fausse', 'version')" | grep -c forbidden)" "1"
check "fonction inconnue refusée" "$(apie nimporte '{}' | grep -c 'unknown function')" "1"
check "version de départ" "$(api version '{}')" "1"

api save_doc '{"kind":"team","id":"A","doc":{"id":"A","name":"Équipe A","archived":false}}' >/dev/null
api save_doc '{"kind":"runner","id":"r1","doc":{"id":"r1","teamId":"A","archived":false}}' >/dev/null
api save_doc '{"kind":"runner","id":"r2","doc":{"id":"r2","teamId":"A","archived":false}}' >/dev/null
check "trois écritures, version 4" "$(api version '{}')" "4"

check "premier envoi stocké" "$(api append "{\"actor\":\"referee\",\"actions\":[$(act x1 r1)]}" | grep -c '"stored": \["x1"\]')" "1"
check "second envoi ignoré" "$(api append "{\"actor\":\"referee\",\"actions\":[$(act x1 r1)]}" | grep -c '"stored": \[\]')" "1"
check "une seule ligne au journal" "$(q "select count(*) from e8to8.actions")" "1"
check "la version n'avance pas sur un doublon" "$(api version '{}')" "5"
check "acteur inconnu refusé" "$(apie append '{"actor":"pirate","actions":[]}' | grep -c 'bad actor')" "1"

V=$(api version '{}')
for i in $(seq 1 50); do api append "{\"actor\":\"referee\",\"actions\":[$(act "c$i" r1)]}" >/dev/null & done
wait
check "50 envois simultanés tous stockés" "$(q "select count(*) from e8to8.actions")" "51"
check "la version avance de 50" "$(( $(api version '{}') - V ))" "50"
check "numéros d'ordre uniques" "$(q "select count(distinct seq) from e8to8.actions")" "51"

check "le journal revient complet, avec ses champs" "$(q "select jsonb_array_length(public.e8to8_api('cle-test','load')->'actions')")" "51"
check "une action relue garde son contenu" "$(q "select public.e8to8_api('cle-test','load')->'actions'->0->>'kind' || '/' || (public.e8to8_api('cle-test','load')->'actions'->0->>'dam') || '/' || (public.e8to8_api('cle-test','load')->'actions'->0->>'actor')")" "reading/100/referee"

api remove '{"kind":"runner","id":"r1"}' >/dev/null
api remove '{"kind":"runner","id":"r2"}' >/dev/null
check "coureur qui a couru : archivé" "$(q "select doc->>'archived' from e8to8.docs where kind='runner' and id='r1'")" "true"
check "coureur sans relevé : supprimé" "$(q "select count(*) from e8to8.docs where kind='runner' and id='r2'")" "0"

api save_settings '{"patch":{"name":"Essai"}}' >/dev/null
api save_settings '{"patch":{"maxSpeedKmh":22}}' >/dev/null
check "les réglages se complètent" "$(q "select settings->>'name' || '/' || (settings->>'maxSpeedKmh') from e8to8.meta")" "Essai/22"

api set_secret '{"kind":"referee","secret":"4821"}' >/dev/null
check "bon code" "$(api check_secret '{"kind":"referee","secret":"4821","ip_hash":"ip1"}')" '{"result": "ok"}'
check "le code arbitre n'ouvre pas le back-office" "$(api check_secret '{"kind":"admin","secret":"4821","ip_hash":"ip1"}')" '{"result": "bad"}'
for i in $(seq 1 8); do api check_secret '{"kind":"referee","secret":"0000","ip_hash":"ip2"}' >/dev/null; done
check "huit essais ratés bloquent" "$(api check_secret '{"kind":"referee","secret":"4821","ip_hash":"ip2"}')" '{"result": "rate"}'
check "le code n'est pas stocké en clair" "$(q "select count(*) from e8to8.meta where referee_hash like '%4821%'")" "0"
check "code trop court refusé" "$(apie set_secret '{"kind":"referee","secret":"12"}' | grep -c 'too short')" "1"

IMG=$(api put_image '{"type":"image/png","base64":"iVBORw0KGgo="}' | sed 's/.*"id": "\([^"]*\)".*/\1/')
check "image relue" "$(api get_image "{\"id\":\"$IMG\"}")" '{"type": "image/png", "base64": "iVBORw0KGgo="}'
check "SVG refusé" "$(apie put_image '{"type":"image/svg+xml","base64":"PHN2Zy8+"}' | grep -c 'violates check')" "1"
check "identifiant d'image invalide" "$(q "select public.e8to8_api('cle-test','get_image','{\"id\":\"x\"}') is null")" "t"

check "anon ne lit pas le journal" "$(qe "set role anon; select count(*) from e8to8.actions" | grep -c 'permission denied')" "1"
check "anon n'appelle pas les fonctions internes" "$(qe "set role anon; select e8to8.load('{}')" | grep -c 'permission denied')" "1"
check "anon passe par la porte d'entrée" "$(q "set role anon; select public.e8to8_api('cle-test','version')")" "$(api version '{}')"

api wipe_race '{}' >/dev/null
check "vider la course garde les équipes" "$(q "select (select count(*) from e8to8.actions) || '/' || (select count(*) from e8to8.docs where kind='team')")" "0/1"

[ $fail = 0 ] && echo "Tout est bon." || { echo "Des vérifications ont échoué."; exit 1; }
