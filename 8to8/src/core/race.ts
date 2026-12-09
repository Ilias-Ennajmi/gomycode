import type { Action, Id, Settings, Team } from './types';

export type Stint = { runnerId: Id; startAt: number; endAt: number | null; dam: number; runMs: number; openingActionId: Id };

export type AnomalyKind = 'lower' | 'speed' | 'jump' | 'twoDevices' | 'resetHigh';

export type TeamRace = {
  teamId: Id;
  totalDam: number;
  adjustDam: number;
  lastDam: number | null;
  lastReadingAt: number | null;
  currentRunnerId: Id | null;
  currentSince: number | null;
  paused: boolean;
  pausedMs: number;
  stints: Stint[];
  anomalies: { actionId: Id; kind: AnomalyKind }[];
};

export type Credit = { at: number; /** Heure du relevé précédent : la distance a été courue entre `from` et `at`. */ from: number; teamId: Id; dam: number; actionId: Id; adjust: boolean };

export type EffectiveAction = Action & { voided: boolean; edited: boolean };

export type Race = {
  status: 'before' | 'running' | 'paused' | 'finished';
  startedAt: number | null;
  endAt: number;
  locked: boolean;
  globalPaused: boolean;
  teams: Record<Id, TeamRace>;
  /** Chaque gain (ou ajustement) de distance, dans l'ordre du temps. */
  credits: Credit[];
  /** Actions triées par heure puis par ordre d'arrivée, corrections appliquées. */
  effective: EffectiveAction[];
};

type Interval = [number, number];

/** En dessous de 300 m, l'arrondi de l'affichage fausse la vitesse : on ne la contrôle pas. */
const SPEED_MIN_DAM = 30;
const TWO_DEVICES_MS = 10_000;
/** En dessous de 3 km au compteur, on ne juge pas une remise à zéro. */
const RESET_CHECK_DAM = 300;

const byTime = (a: { at: number; seq: number }, b: { at: number; seq: number }) => a.at - b.at || a.seq - b.seq;

function emptyTeam(teamId: Id): TeamRace {
  return {
    teamId, totalDam: 0, adjustDam: 0, lastDam: null, lastReadingAt: null, currentRunnerId: null, currentSince: null,
    paused: false, pausedMs: 0, stints: [], anomalies: [],
  };
}

/**
 * Partage la distance gagnée entre deux relevés entre les relais qui couvrent cette période, au prorata du temps
 * couru par chacun. Un seul relais : il prend tout. Le total de l'équipe ne change jamais, au décamètre près.
 */
function shareChunk(stints: Stint[], c: { from: number; to: number; dam: number }, active: (from: number, to: number) => number): void {
  const parts = stints.map((s) => active(Math.max(c.from, s.startAt), Math.min(c.to, s.endAt ?? c.to)));
  const total = parts.reduce((n, x) => n + x, 0);
  if (total <= 0) {
    // Aucun temps couru mesurable (relevés hors course) : au relais en place juste avant le relevé.
    const holder = [...stints].reverse().find((s) => s.startAt < c.to) ?? stints[0];
    if (holder) holder.dam += c.dam;
    return;
  }
  let given = 0;
  let biggest = 0;
  parts.forEach((ms, i) => {
    if (ms <= 0) return;
    const share = Math.floor((c.dam * ms) / total);
    stints[i].dam += share;
    given += share;
    if (ms > parts[biggest]) biggest = i;
  });
  stints[biggest].dam += c.dam - given;
}

/** Applique corrections et annulations, puis trie. */
export function effectiveActions(actions: Action[]): EffectiveAction[] {
  const sorted = [...actions].sort(byTime);
  const base = new Map<Id, EffectiveAction>();
  for (const a of sorted) {
    if (a.kind !== 'edit' && a.kind !== 'void') base.set(a.id, { ...a, voided: false, edited: false });
  }
  for (const a of sorted) {
    if (a.kind === 'void') {
      const t = base.get(a.target);
      if (t) t.voided = true;
    } else if (a.kind === 'edit') {
      const t = base.get(a.target);
      if (!t) continue;
      t.edited = true;
      if (a.newAt !== undefined) t.at = a.newAt;
      if (t.kind === 'reading') {
        if (a.dam !== undefined) t.dam = a.dam;
        if (a.runnerId !== undefined) t.runnerId = a.runnerId;
      } else if (t.kind === 'switch') {
        if (a.runnerId !== undefined) t.runnerId = a.runnerId;
      } else if (t.kind === 'adjust' && a.dam !== undefined) {
        t.dam = a.dam;
      }
    }
  }
  return [...base.values()].sort(byTime);
}

/** Intervalles de pause pour une cible (`undefined` = tout le monde), fermés à `until` s'ils sont ouverts. */
function pauseIntervals(eff: EffectiveAction[], teamId: Id | undefined, until: number): { list: Interval[]; open: boolean } {
  const list: Interval[] = [];
  let openAt: number | null = null;
  for (const a of eff) {
    if (a.voided || (a.kind !== 'pause' && a.kind !== 'resume') || a.teamId !== teamId) continue;
    if (a.kind === 'pause' && openAt === null) openAt = a.at;
    if (a.kind === 'resume' && openAt !== null) {
      list.push([openAt, a.at]);
      openAt = null;
    }
  }
  if (openAt !== null) list.push([openAt, Math.max(openAt, until)]);
  return { list, open: openAt !== null };
}

function merge(list: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const [s, e] of [...list].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

function overlap(from: number, to: number, list: Interval[]): number {
  let ms = 0;
  for (const [s, e] of list) ms += Math.max(0, Math.min(to, e) - Math.max(from, s));
  return ms;
}

/**
 * `freeze` : par équipe, l'instant où sa vue est figée (sa dernière publication). Le relais en cours
 * n'accumule pas de temps au-delà.
 */
export function computeRace(settings: Settings, teams: Team[], actions: Action[], now: number, freeze?: Record<Id, number>): Race {
  const eff = effectiveActions(actions);
  const live = eff.filter((a) => !a.voided);

  const startedAt = live.find((a) => a.kind === 'start')?.at ?? null;
  const endAt = settings.endAt;
  const horizon = Math.min(now, endAt);
  let locked = false;
  for (const a of live) {
    if (a.kind === 'lock') locked = true;
    if (a.kind === 'unlock') locked = false;
  }

  const global = pauseIntervals(eff, undefined, now);

  /** Temps réellement couru entre deux instants pour une équipe : dans la course, hors pauses. */
  const activeMs = (from: number, to: number, pauses: Interval[]): number => {
    if (startedAt === null) return 0;
    const a = Math.max(from, startedAt);
    const b = Math.min(to, endAt);
    return b <= a ? 0 : b - a - overlap(a, b, pauses);
  };

  const out: Record<Id, TeamRace> = {};
  const credits: Credit[] = [];
  for (const t of teams) out[t.id] = emptyTeam(t.id);

  const ids = new Set<Id>(teams.map((t) => t.id));
  for (const a of live) if (a.kind === 'reading' || a.kind === 'switch' || a.kind === 'adjust') ids.add(a.teamId);

  for (const teamId of ids) {
    const T = (out[teamId] ??= emptyTeam(teamId));
    const own = pauseIntervals(eff, teamId, now);
    const pauses = merge([...global.list, ...own.list]);
    T.paused = own.open;
    T.pausedMs = startedAt === null ? 0 : overlap(startedAt, horizon, merge(own.list));

    let prevAt = 0;
    let prevDevice = '';
    let prevReferee: Id | null = null;
    /** Distance gagnée entre deux relevés : partagée ensuite entre les relais, au prorata du temps couru. */
    const chunks: { from: number; to: number; dam: number }[] = [];
    /** Le relais en cours : le dernier ouvert. */
    const current = (): Stint | undefined => T.stints[T.stints.length - 1];
    const openStint = (runnerId: Id, at: number, actionId: Id) => {
      const was = current();
      if (was) was.endAt = at;
      T.stints.push({ runnerId, startAt: at, endAt: null, dam: 0, runMs: 0, openingActionId: actionId });
    };
    for (const a of live) {
      if (a.kind === 'adjust' && a.teamId === teamId) {
        T.adjustDam += a.dam;
        credits.push({ at: a.at, from: a.at, teamId, dam: a.dam, actionId: a.id, adjust: true });
      }
      if (a.kind === 'switch' && a.teamId === teamId) {
        if (current()?.runnerId !== a.runnerId) openStint(a.runnerId, a.at, a.id);
        continue;
      }
      if (a.kind !== 'reading' || a.teamId !== teamId) continue;

      if (T.lastDam === null) {
        // Premier relevé : le chiffre de départ. Il ouvre le relais, sauf si ce coureur est déjà annoncé.
        if (current()?.runnerId !== a.runnerId) openStint(a.runnerId, a.at, a.id);
        T.lastDam = a.dam;
      } else {
        let credit = 0;
        if (a.reset) {
          // Un tapis remis à zéro repart de presque rien. Un chiffre encore proche de l'ancien trahit
          // plutôt une faute de frappe sur le relevé précédent, masquée par une fausse remise à zéro.
          if (T.lastDam >= RESET_CHECK_DAM && a.dam > T.lastDam / 2) T.anomalies.push({ actionId: a.id, kind: 'resetHigh' });
          if (a.damBeforeReset !== undefined) credit = Math.max(0, a.damBeforeReset - T.lastDam);
          T.lastDam = a.dam;
        } else if (a.dam < T.lastDam) {
          T.anomalies.push({ actionId: a.id, kind: 'lower' });
        } else {
          credit = a.dam - T.lastDam;
          T.lastDam = a.dam;
        }
        // Deux arbitres du même tapis qui se relaient ont chacun leur téléphone : ce n'est pas une anomalie.
        const relay = !!a.refereeId && !!prevReferee && a.refereeId !== prevReferee;
        if (a.device !== prevDevice && !relay && a.at - prevAt <= TWO_DEVICES_MS) T.anomalies.push({ actionId: a.id, kind: 'twoDevices' });
        if (credit >= SPEED_MIN_DAM) {
          const ms = activeMs(prevAt, a.at, pauses);
          if (ms <= 0 || credit / 100 / (ms / 3_600_000) > settings.maxSpeedKmh) T.anomalies.push({ actionId: a.id, kind: 'speed' });
        }
        if (credit > settings.maxJumpDam) T.anomalies.push({ actionId: a.id, kind: 'jump' });

        if (credit > 0) {
          chunks.push({ from: Math.min(prevAt, a.at), to: a.at, dam: credit });
          credits.push({ at: a.at, from: Math.min(prevAt, a.at), teamId, dam: credit, actionId: a.id, adjust: false });
        }
        // Ancienne façon : un relevé avec un autre coureur vaut aussi changement, après le relevé.
        if (current()?.runnerId !== a.runnerId) openStint(a.runnerId, a.at, a.id);
      }
      prevAt = a.at;
      prevDevice = a.device;
      prevReferee = a.refereeId ?? null;
      T.lastReadingAt = a.at;
    }

    const until = Math.min(now, freeze?.[teamId] ?? now);
    for (const s of T.stints) s.runMs = activeMs(s.startAt, s.endAt ?? Math.max(s.startAt, until), pauses);
    for (const c of chunks) shareChunk(T.stints, c, (from, to) => activeMs(from, to, pauses));
    const last = T.stints[T.stints.length - 1];
    if (last && last.endAt === null) {
      T.currentRunnerId = last.runnerId;
      T.currentSince = last.startAt;
    }
    T.totalDam = T.stints.reduce((sum, s) => sum + s.dam, 0) + T.adjustDam;
  }

  const status: Race['status'] =
    locked || now >= endAt ? 'finished' : startedAt === null ? 'before' : global.open ? 'paused' : 'running';

  credits.sort((a, b) => a.at - b.at);
  return { status, startedAt, endAt, locked, globalPaused: global.open, teams: out, credits, effective: eff };
}
