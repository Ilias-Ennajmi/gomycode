import { pendingActions } from './publish';
import type { AnomalyKind, Race } from './race';
import type { Action, Id, NewAction, RaceData, Settings } from './types';

const MIN = 60_000;
/** Un relevé saisi jusqu'à deux minutes avant l'heure du tour compte pour ce tour. */
export const ROUND_EARLY_MS = 2 * MIN;
/** Un tapis sans aucune saisie depuis vingt minutes est signalé. */
export const IDLE_ALERT_MS = 20 * MIN;
/** Les anomalies qui retiennent un tapis hors de la publication automatique. */
export const HELD: AnomalyKind[] = ['lower', 'speed', 'jump', 'resetHigh'];

const roundMs = (s: Settings) => Math.max(1, s.roundMin) * MIN;

export function roundAt(s: Settings, k: number): number {
  return s.startAt + k * roundMs(s);
}

/** Le tour en cours : 0 au départ, le dernier tombe à l'heure de fin. `null` avant le départ prévu. */
export function currentRound(s: Settings, now: number): number | null {
  if (now < s.startAt) return null;
  return Math.floor((Math.min(now, s.endAt) - s.startAt) / roundMs(s));
}

/** Avant le bip, le clavier est déjà ouvert : quinze secondes pour se préparer, sans pouvoir valider. */
export const CALL_LEAD_MS = 15_000;
/** Après le bip, dix secondes par tapis pour valider : le chiffre est daté de l'heure de l'appel. */
export const CALL_WINDOW_MS = 10_000;
/** Un appel lancé à la main part un peu après ce délai : les téléphones, qui relisent toutes les deux secondes, ont le temps de le voir. */
export const MANUAL_CALL_DELAY_MS = CALL_LEAD_MS + 5_000;

export type Call = { at: number; text: string; manual: boolean };

/**
 * Les appels entre deux instants : chaque tour (le premier un tour après le départ prévu, le dernier à l'heure de fin)
 * et l'appel lancé à la main. Tous les tapis saisissent à la même heure : le classement compare des chiffres du même instant.
 */
export function callsBetween(s: Settings, from: number, to: number): Call[] {
  const out: Call[] = [];
  const rm = roundMs(s);
  const first = Math.max(1, Math.floor((from - s.startAt) / rm));
  for (let k = first; ; k += 1) {
    const at = Math.min(roundAt(s, k), s.endAt);
    if (at > to) break;
    if (at >= from && !out.some((c) => c.at === at)) out.push({ at, text: '', manual: false });
    if (at >= s.endAt) break;
  }
  if (s.call && s.call.at >= from && s.call.at <= to) {
    const same = out.find((c) => Math.abs(c.at - (s.call as { at: number }).at) < CALL_WINDOW_MS);
    if (same) Object.assign(same, { text: s.call.text, manual: true });
    else out.push({ at: s.call.at, text: s.call.text, manual: true });
  }
  return out.sort((a, b) => a.at - b.at);
}

export type CallPhase = {
  /** `soon` : préparation, clavier ouvert. `now` : bip passé, dans la fenêtre de saisie. `late` : plus tard, toujours pas de chiffre. */
  phase: 'soon' | 'now' | 'late';
  call: Call;
  /** Avant le bip (`soon`) ou avant la fin de la fenêtre (`now`). */
  leftMs: number;
};

/** Où en est un tapis face aux appels. `null` : rien à faire (pas de départ, ou chiffre déjà donné pour le dernier appel). */
export function callPhase(s: Settings, startedAt: number | null, lastReadingAt: number | null, now: number, windowMs = CALL_WINDOW_MS): CallPhase | null {
  if (startedAt === null) return null;
  const soon = callsBetween(s, now + 1, now + CALL_LEAD_MS)[0];
  if (soon) return { phase: 'soon', call: soon, leftMs: soon.at - now };
  const due = callsBetween(s, startedAt + 1, now).at(-1);
  // Un chiffre daté du bip (ou plus tard) répond à l'appel. Un chiffre en retard sur l'appel d'avant ne compte pas pour celui-ci.
  if (!due || (lastReadingAt ?? -Infinity) >= due.at) return null;
  return now < due.at + windowMs ? { phase: 'now', call: due, leftMs: due.at + windowMs - now } : { phase: 'late', call: due, leftMs: 0 };
}

/** L'heure à laquelle dater un chiffre saisi pour cet appel : celle du bip, si on est dans la fenêtre. */
export function stampFor(p: CallPhase | null, now: number): number {
  return p && p.phase === 'now' ? p.call.at : now;
}

export type RoundRow = {
  teamId: Id;
  /** Un relevé est tombé dans la fenêtre du tour. */
  filled: boolean;
  /** Dernier relevé du tapis (publié ou non) et dernier relevé en attente. */
  lastReading: (Action & { kind: 'reading' }) | null;
  lastPending: (Action & { kind: 'reading' }) | null;
  pendingCount: number;
  /** Ce que la publication ajouterait au total public. */
  deltaDam: number;
  anomalies: AnomalyKind[];
  reassigned: boolean;
  /** Numéro d'ordre à publier pour couvrir tout ce qui est en attente. */
  maxSeq: number;
  publishedThisRound: boolean;
  idleMs: number | null;
};

/** Les actions en attente et celles qu'elles corrigent : une correction en attente peut rendre douteux un relevé déjà publié. */
const touched = (list: Action[]) => new Set(list.flatMap((a) => (a.kind === 'edit' || a.kind === 'void' ? [a.id, a.target] : [a.id])));

const isReading = (a: Action): a is Action & { kind: 'reading' } => a.kind === 'reading';

export function roundRows(data: RaceData, full: Race, published: Race, k: number, now: number): RoundRow[] {
  const s = data.settings;
  const from = roundAt(s, k) - ROUND_EARLY_MS;
  const to = roundAt(s, k + 1) - ROUND_EARLY_MS;
  const pending = pendingActions(data.actions);
  const live = new Map(full.effective.filter((a) => !a.voided).map((a) => [a.id, a]));
  return data.teams
    .filter((t) => !t.archived)
    .sort((a, b) => a.sort - b.sort)
    .map((t) => {
      const mine = pending[t.id] ?? [];
      const ids = touched(mine);
      const readings = [...live.values()].filter((a): a is typeof a & { kind: 'reading' } => isReading(a) && a.teamId === t.id).sort((a, b) => a.at - b.at);
      const lastReading = readings.at(-1) ?? null;
      const lastPending = [...readings].reverse().find((a) => ids.has(a.id)) ?? null;
      const F = full.teams[t.id];
      const anomalies = [...new Set((F?.anomalies ?? []).filter((x) => ids.has(x.actionId)).map((x) => x.kind))];
      return {
        teamId: t.id,
        filled: readings.some((a) => a.at >= from && a.at < to),
        lastReading,
        lastPending,
        pendingCount: mine.length,
        deltaDam: (F?.totalDam ?? 0) - (published.teams[t.id]?.totalDam ?? 0),
        anomalies,
        reassigned: mine.some((a) => a.flag === 'reassigned'),
        maxSeq: mine.reduce((n, a) => Math.max(n, a.seq), 0),
        publishedThisRound: data.actions.some((a) => a.kind === 'publish' && a.at >= roundAt(s, k) && t.id in a.upTo),
        idleMs: full.startedAt === null ? null : now - Math.max(lastReading?.at ?? full.startedAt, full.startedAt),
      };
    });
}

/**
 * Le filet de sécurité : si l'organisateur n'a pas publié un tapis depuis l'heure du tour et que le délai est
 * passé, on publie ce tapis, sauf s'il a un chiffre douteux en attente. `null` : rien à faire.
 * Le même état du journal redonne le même identifiant : deux serveurs ne publient pas deux fois.
 */
export function autoPublish(data: RaceData, full: Race, now: number): (NewAction & { kind: 'publish' }) | null {
  const s = data.settings;
  if (s.autoPublishMin <= 0 || full.startedAt === null || full.locked || now >= s.endAt) return null;
  const k = currentRound(s, now);
  if (k === null || now < roundAt(s, k) + s.autoPublishMin * MIN) return null;
  const pending = pendingActions(data.actions);
  const upTo: Record<Id, number> = {};
  for (const t of data.teams) {
    const mine = pending[t.id] ?? [];
    if (mine.length === 0) continue;
    if (data.actions.some((a) => a.kind === 'publish' && a.at >= roundAt(s, k) && t.id in a.upTo)) continue;
    const ids = touched(mine);
    if ((full.teams[t.id]?.anomalies ?? []).some((x) => ids.has(x.actionId) && HELD.includes(x.kind))) continue;
    if (mine.some((a) => a.flag === 'reassigned')) continue;
    upTo[t.id] = mine.reduce((n, a) => Math.max(n, a.seq), 0);
  }
  if (Object.keys(upTo).length === 0) return null;
  const maxSeq = data.actions.reduce((n, a) => Math.max(n, a.seq), 0);
  return { id: `auto-${s.epoch ?? 0}-${k}-${maxSeq}`, at: now, device: 'auto', kind: 'publish', upTo };
}

