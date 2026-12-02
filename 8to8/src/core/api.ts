import { computeRace } from './race';
import { buildSnapshot, type PublicSnapshot } from './snapshot';
import type { Store } from './store';
import type { Role } from './token';
import type { Id, NewAction, RaceData } from './types';

export type ApiResult = { status: number; body: unknown };

const ID = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_DAM = 99_999;
const MAX_BATCH = 500;
/** Tolérance sur l'horloge : au-delà, l'heure d'une action est ramenée à l'heure du serveur. */
const FUTURE_MS = 5000;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/**
 * Nettoie une action reçue : ne garde que les champs connus, vérifie équipes et coureurs.
 * `known` contient les identifiants d'actions déjà au journal ou plus haut dans le lot.
 */
function clean(raw: unknown, data: RaceData, known: Set<Id>, now: number): NewAction | null {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== 'string' || !ID.test(raw.id)) return null;
  if (typeof raw.at !== 'number' || !Number.isFinite(raw.at) || raw.at <= 0) return null;
  const base = { id: raw.id, at: Math.min(Math.round(raw.at), now + FUTURE_MS), device: isStr(raw.device, 40) ? raw.device : '?' };
  const team = (id: unknown) => typeof id === 'string' && data.teams.some((t) => t.id === id);
  const runnerIn = (id: unknown, teamId?: unknown) =>
    typeof id === 'string' && data.runners.some((r) => r.id === id && (teamId === undefined || r.teamId === teamId));

  switch (raw.kind) {
    case 'start':
    case 'lock':
    case 'unlock':
      return { ...base, kind: raw.kind };
    case 'pause':
    case 'resume':
      if (raw.teamId === undefined) return { ...base, kind: raw.kind };
      return team(raw.teamId) ? { ...base, kind: raw.kind, teamId: raw.teamId as Id } : null;
    case 'reading': {
      if (!team(raw.teamId) || !runnerIn(raw.runnerId, raw.teamId) || !isInt(raw.dam, 0, MAX_DAM)) return null;
      const a: NewAction = { ...base, kind: 'reading', teamId: raw.teamId as Id, runnerId: raw.runnerId as Id, dam: raw.dam };
      if (raw.reset === true) {
        a.reset = true;
        if (raw.damBeforeReset !== undefined) {
          if (!isInt(raw.damBeforeReset, 0, MAX_DAM)) return null;
          a.damBeforeReset = raw.damBeforeReset;
        }
      }
      return a;
    }
    case 'adjust':
      if (!team(raw.teamId) || !isInt(raw.dam, -MAX_DAM, MAX_DAM) || raw.dam === 0) return null;
      if (typeof raw.reason !== 'string' || !isStr(raw.reason.trim(), 200)) return null;
      return { ...base, kind: 'adjust', teamId: raw.teamId as Id, dam: raw.dam, reason: raw.reason.trim() };
    case 'void':
      return typeof raw.target === 'string' && known.has(raw.target) ? { ...base, kind: 'void', target: raw.target } : null;
    case 'edit': {
      if (typeof raw.target !== 'string' || !known.has(raw.target)) return null;
      const a: NewAction = { ...base, kind: 'edit', target: raw.target };
      if (raw.dam !== undefined) {
        if (!isInt(raw.dam, -MAX_DAM, MAX_DAM)) return null;
        a.dam = raw.dam;
      }
      if (raw.runnerId !== undefined) {
        if (!runnerIn(raw.runnerId)) return null;
        a.runnerId = raw.runnerId as Id;
      }
      if (raw.newAt !== undefined) {
        if (typeof raw.newAt !== 'number' || !Number.isFinite(raw.newAt) || raw.newAt <= 0) return null;
        a.newAt = Math.min(Math.round(raw.newAt), now + FUTURE_MS);
      }
      return a.dam === undefined && a.runnerId === undefined && a.newAt === undefined ? null : a;
    }
    default:
      return null;
  }
}

/** Reçoit un lot d'actions de l'arbitre. Tout le lot est accepté, ou rien. */
export async function postActions(store: Store, role: Role | null, body: unknown, now: number): Promise<ApiResult> {
  if (role === null) return { status: 401, body: { error: 'auth' } };
  if (!isObj(body) || !Array.isArray(body.actions) || body.actions.length === 0 || body.actions.length > MAX_BATCH) {
    return { status: 400, body: { error: 'bad_request' } };
  }
  const data = await store.load();
  // Une tablette restée sur une course vidée entre-temps : ses saisies n'appartiennent plus à cette course.
  const epoch = data.settings.epoch ?? 0;
  if ((typeof body.epoch === 'number' ? body.epoch : 0) !== epoch) return { status: 409, body: { error: 'epoch', epoch } };
  const known = new Set(data.actions.map((a) => a.id));
  const cleaned: NewAction[] = [];
  for (const raw of body.actions) {
    const a = clean(raw, data, known, now);
    if (!a) return { status: 400, body: { error: 'bad_action', id: isObj(raw) ? raw.id : null } };
    known.add(a.id);
    cleaned.push(a);
  }
  const fresh = cleaned.filter((a) => !data.actions.some((x) => x.id === a.id));
  // Le verrou est suivi au fil du lot : « déverrouiller puis corriger » passe, « corriger puis déverrouiller » non.
  let locked = computeRace(data.settings, data.teams, data.actions, now).locked;
  for (const a of fresh) {
    if (a.kind === 'unlock') locked = false;
    else if (locked) return { status: 403, body: { error: 'locked' } };
    else if (a.kind === 'lock') locked = true;
  }
  const res = await store.append(cleaned, role);
  return { status: 200, body: res };
}

let cache: { v: number; at: number; snap: PublicSnapshot } | null = null;
/** Un instantané calculé il y a moins d'une seconde est resservi tel quel. */
const CACHE_MS = 1000;

/** État pour l'écran et les téléphones. Si le client a déjà cette version : la version seule. */
export async function publicState(store: Store, clientV: number | null, now: number): Promise<PublicSnapshot | { v: number; serverNow: number }> {
  const v = await store.version();
  if (clientV === v) return { v, serverNow: now };
  if (cache && cache.v === v && Math.abs(now - cache.at) < CACHE_MS) return { ...cache.snap, serverNow: now };
  const snap = buildSnapshot(await store.load(), now);
  cache = { v, at: now, snap };
  return snap;
}
