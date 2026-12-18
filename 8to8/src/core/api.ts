import { covers, onDuty, refereeTeamIds } from './referees';
import { computeRace } from './race';
import { parseImage } from './images';
import { autoPublish } from './rounds';
import type { Actor } from './session';
import { buildSnapshot, type PublicSnapshot } from './snapshot';
import type { Store } from './store';
import type { Action, Id, NewAction, RaceData, Referee } from './types';

export type ApiResult = { status: number; body: unknown };

const ID = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_DAM = 99_999;
const MAX_BATCH = 500;
/** Tolérance sur l'horloge : au-delà, l'heure d'une action est ramenée à l'heure du serveur. */
const FUTURE_MS = 5000;
/** Une action datée de plus de six heures avant le départ (ou avant maintenant, s'il est plus tôt) est refusée. */
const PAST_MS = 6 * 3_600_000;
/** Plafond du journal : bien au-delà d'une course réelle (quelques milliers d'actions), il protège la base d'un téléphone emballé. */
export const MAX_ACTIONS = 50_000;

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
  const floor = Math.min(data.settings.startAt, now) - PAST_MS;
  if (typeof raw.at !== 'number' || !Number.isFinite(raw.at) || raw.at < floor) return null;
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
    case 'switch':
      if (!team(raw.teamId) || !runnerIn(raw.runnerId, raw.teamId)) return null;
      return { ...base, kind: 'switch', teamId: raw.teamId as Id, runnerId: raw.runnerId as Id };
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
        if (typeof raw.newAt !== 'number' || !Number.isFinite(raw.newAt) || raw.newAt < floor) return null;
        a.newAt = Math.min(Math.round(raw.newAt), now + FUTURE_MS);
      }
      return a.dam === undefined && a.runnerId === undefined && a.newAt === undefined ? null : a;
    }
    case 'publish': {
      if (!isObj(raw.upTo)) return null;
      const upTo: Record<Id, number> = {};
      for (const [teamId, seq] of Object.entries(raw.upTo)) {
        if (!team(teamId) || !isInt(seq, 0, Number.MAX_SAFE_INTEGER)) return null;
        upTo[teamId] = seq;
      }
      return Object.keys(upTo).length === 0 ? null : { ...base, kind: 'publish', upTo };
    }
    case 'duty':
      if (!team(raw.teamId) || typeof raw.holderId !== 'string') return null;
      if (!data.referees.some((r) => r.id === raw.holderId && r.active && covers(r, raw.teamId as Id))) return null;
      return { ...base, kind: 'duty', teamId: raw.teamId as Id, holderId: raw.holderId };
    default:
      return null;
  }
}

type Target = Pick<Action, 'kind'> & { teamId?: Id };
type DutyCtx = { referees: Referee[]; actions: { kind: string; teamId?: Id; holderId?: Id; voided?: boolean }[] };
const DRAIN_MS = 3_600_000;

/**
 * Ce qu'un arbitre a le droit d'envoyer : les relevés et pauses de son tapis, et la correction ou
 * l'annulation de ceux-ci (les siens ou ceux de son binôme). Jamais un autre tapis, jamais la course entière.
 * Renvoie l'action marquée, ou `null` si elle est hors de son périmètre.
 */
function scoped(a: NewAction, ref: Referee, targets: Map<Id, Target>, now: number, duty?: DutyCtx): NewAction | null {
  // Désactivé : il peut encore vider, dans l'heure, ce que son téléphone gardait d'avant. C'est signalé à l'organisateur.
  const late = !ref.active;
  if (late && !(ref.deactivatedAt && a.at <= ref.deactivatedAt && now - ref.deactivatedAt <= DRAIN_MS)) return null;
  let teamId: Id | undefined;
  // Prendre le tapis pour soi ; ou, si on le tient, le passer à un autre arbitre actif de ce tapis.
  if (a.kind === 'duty') {
    if (late) return null;
    if (a.holderId !== ref.id) {
      if (!duty || onDuty(duty.referees, duty.actions, a.teamId) !== ref.id) return null;
      if (!duty.referees.some((r) => r.id === a.holderId && r.active && covers(r, a.teamId))) return null;
    }
    teamId = a.teamId;
  } else if (a.kind === 'reading' || a.kind === 'switch') teamId = a.teamId;
  // Pas de pause pour un arbitre : seul l'organisateur arrête un tapis.
  else if (a.kind === 'void' || a.kind === 'edit') {
    const t = targets.get(a.target);
    if (t && (t.kind === 'reading' || t.kind === 'switch')) teamId = t.teamId;
  }
  if (teamId === undefined) return null;
  if (covers(ref, teamId)) return late ? { ...a, refereeId: ref.id, flag: 'reassigned' } : { ...a, refereeId: ref.id };
  // Saisie faite pour son ancien tapis, avant d'en changer : reçue, mais signalée à l'organisateur.
  // L'heure `a.at` vient du téléphone : la fenêtre se mesure aussi à l'heure du serveur, sinon il suffirait d'antidater.
  if (teamId === ref.prevTeamId && ref.movedAt && a.at <= ref.movedAt && now - ref.movedAt <= DRAIN_MS) return { ...a, refereeId: ref.id, flag: 'reassigned' };
  return null;
}

/** Reçoit un lot d'actions. Tout le lot est accepté, ou rien : l'action fautive est nommée pour être écartée. */
export async function postActions(store: Store, actor: Actor | null, body: unknown, now: number): Promise<ApiResult> {
  if (actor === null) return { status: 401, body: { error: 'auth' } };
  if (!isObj(body) || !Array.isArray(body.actions) || body.actions.length === 0 || body.actions.length > MAX_BATCH) {
    return { status: 400, body: { error: 'bad_request' } };
  }
  const data = await store.load();
  // Une tablette restée sur une course vidée entre-temps : ses saisies n'appartiennent plus à cette course.
  const epoch = data.settings.epoch ?? 0;
  if ((typeof body.epoch === 'number' ? body.epoch : 0) !== epoch) return { status: 409, body: { error: 'epoch', epoch } };
  const known = new Set(data.actions.map((a) => a.id));
  const targets = new Map<Id, Target>(data.actions.map((a) => [a.id, a as Target]));
  const cleaned: NewAction[] = [];
  for (const raw of body.actions) {
    const bad = (reason: 'bad' | 'scope') => ({ status: 400, body: { error: 'bad_action', reason, id: isObj(raw) ? raw.id : null } });
    const c = clean(raw, data, known, now);
    if (!c) return bad('bad');
    // Une correction ne déplace pas un relais vers le coureur d'une autre équipe.
    if (c.kind === 'edit' && c.runnerId !== undefined) {
      const teamId = targets.get(c.target)?.teamId;
      if (!data.runners.some((r) => r.id === c.runnerId && r.teamId === teamId)) return bad('bad');
    }
    const a = actor.role === 'admin' ? { ...c, refereeId: null } : scoped(c, actor.referee, targets, now, { referees: data.referees, actions: [...data.actions, ...cleaned] });
    if (!a) return bad('scope');
    known.add(a.id);
    if (!targets.has(a.id)) targets.set(a.id, a as Target);
    cleaned.push(a);
  }
  const fresh = cleaned.filter((a) => !data.actions.some((x) => x.id === a.id));
  // Le verrou est suivi au fil du lot : « déverrouiller puis corriger » passe, « corriger puis déverrouiller » non.
  // Publier reste permis course verrouillée : le dernier tour se publie après les relevés finaux.
  let locked = computeRace(data.settings, data.teams, data.actions, now).locked;
  for (const a of fresh) {
    if (a.kind === 'unlock') locked = false;
    else if (locked && a.kind !== 'publish' && a.kind !== 'duty') return { status: 403, body: { error: 'locked' } };
    else if (a.kind === 'lock') locked = true;
  }
  if (data.actions.length + fresh.length > MAX_ACTIONS) return { status: 507, body: { error: 'full' } };
  const res = await store.append(cleaned, actor.role);
  return { status: 200, body: res };
}

/**
 * Ce que reçoit la page d'arbitrage. Jamais l'empreinte des codes. Un arbitre ne reçoit que son tapis :
 * son équipe, ses coureurs, les actions qui la concernent et celles de la course entière.
 */
export function refereeView(data: RaceData, actor: Actor) {
  const referees = data.referees.map(({ codeSeal: _seal, ...r }) => ({ ...r, codeHash: '' }));
  const { vault: _vault, ...settings } = data.settings;
  if (actor.role === 'admin') return { ...data, settings, referees, me: null };
  const me = actor.referee;
  const byId = new Map(data.actions.map((a) => [a.id, a]));
  const mine = (a: Action): boolean => {
    if (a.kind === 'publish') return false;
    if (a.kind === 'edit' || a.kind === 'void') {
      const t = byId.get(a.target);
      return !!t && t.kind !== 'edit' && t.kind !== 'void' && mine(t);
    }
    if (a.kind === 'reading' || a.kind === 'switch' || a.kind === 'adjust' || a.kind === 'duty') return covers(me, a.teamId);
    if (a.kind === 'pause' || a.kind === 'resume') return a.teamId === undefined || covers(me, a.teamId);
    return true;
  };
  return {
    ...data,
    settings,
    teams: data.teams.filter((t) => covers(me, t.id)),
    // Les téléphones des coureurs ne servent qu'à l'organisateur.
    runners: data.runners.filter((r) => covers(me, r.teamId)).map((r) => ({ ...r, phone: '' })),
    actions: data.actions.filter(mine),
    media: [],
    proofs: data.proofs.filter((p) => byId.get(p.actionId) && mine(byId.get(p.actionId) as Action)),
    nudges: data.nudges.filter((n) => covers(me, n.teamId)),
    referees: referees.filter((r) => refereeTeamIds(r).some((t) => covers(me, t))),
    me: { id: me.id, name: me.name, teamId: me.teamId, teamIds: refereeTeamIds(me) },
  };
}

/** Reçoit la photo justificative d'un relevé. Renvoyée deux fois, elle n'est gardée qu'une fois. */
export async function postProof(store: Store, actor: Actor | null, body: unknown): Promise<ApiResult> {
  if (actor === null) return { status: 401, body: { error: 'auth' } };
  if (!isObj(body) || typeof body.actionId !== 'string' || typeof body.dataUrl !== 'string' || typeof body.takenAt !== 'number' || !Number.isFinite(body.takenAt)) {
    return { status: 400, body: { error: 'bad_request' } };
  }
  if (body.dataUrl.length > 560_000) return { status: 413, body: { error: 'too_big' } };
  if (Math.abs(body.takenAt - Date.now()) > 7 * 86_400_000) return { status: 400, body: { error: 'bad_request' } };
  const data = await store.load();
  const a = data.actions.find((x) => x.id === body.actionId);
  // Le relevé n'est pas encore arrivé : le téléphone réessaiera après l'avoir envoyé.
  if (!a) return { status: 409, body: { error: 'unknown_action' } };
  if (a.kind !== 'reading') return { status: 400, body: { error: 'bad_request' } };
  // La photo appartient à qui a saisi le relevé : le binôme ne peut pas la remplacer par la sienne.
  if (actor.role === 'referee' && a.refereeId !== actor.referee.id) return { status: 403, body: { error: 'scope' } };
  try {
    parseImage(body.dataUrl);
  } catch {
    return { status: 400, body: { error: 'bad_image' } };
  }
  // Une panne du magasin n'est pas une mauvaise image : le téléphone garde la photo et réessaie.
  try {
    await store.putProof({ actionId: a.id, refereeId: actor.role === 'referee' ? actor.referee.id : null, takenAt: Math.round(body.takenAt), dataUrl: body.dataUrl });
  } catch {
    return { status: 503, body: { error: 'store' } };
  }
  return { status: 200, body: { ok: true } };
}

let lastAuto = 0;
/** La publication automatique n'est évaluée qu'une fois toutes les dix secondes par serveur. */
const AUTO_EVERY_MS = 10_000;

/** Le filet de sécurité de la publication : pas de tâche planifiée, il tourne à l'occasion d'une requête. */
/** Renvoie `true` si une publication a été écrite (la course lue avant est alors dépassée). */
export async function runAutoPublish(store: Store, now: number, force = false): Promise<boolean> {
  if (!force && Math.abs(now - lastAuto) < AUTO_EVERY_MS) return false;
  lastAuto = now;
  const data = await store.load();
  const a = autoPublish(data, computeRace(data.settings, data.teams, data.actions, now), now);
  if (a) await store.append([a], 'admin');
  return a !== null && a !== undefined;
}

let cache: { v: number; at: number; snap: PublicSnapshot } | null = null;
/** Un instantané calculé il y a moins d'une seconde est resservi tel quel. */
const CACHE_MS = 1000;

/** État pour l'écran et les téléphones. Si le client a déjà cette version : la version seule. */
export async function publicState(store: Store, clientV: number | null, now: number): Promise<PublicSnapshot | { v: number; serverNow: number }> {
  await runAutoPublish(store, now);
  const v = await store.version();
  if (clientV === v) return { v, serverNow: now };
  if (cache && cache.v === v && Math.abs(now - cache.at) < CACHE_MS) return { ...cache.snap, serverNow: now };
  const snap = buildSnapshot(await store.load(), now);
  cache = { v, at: now, snap };
  return snap;
}
