import { paceMsPerKm } from './km';
import type { Race } from './race';
import { alertDelays, balanceRows, ranking, runnerStats, type BalanceFlag } from './stats';
import type { Id, Runner, Settings, Team } from './types';

/**
 * Où en est un coureur face à la règle du temps minimum.
 * `ok` : minimum atteint. `short` : en dessous, sans urgence. `warn` : à faire courir (rappel de fin, ou pas
 * encore monté sur le tapis passé le délai). `late` : ne peut plus l'atteindre.
 */
export type Level = 'ok' | 'short' | 'warn' | 'late';

export type PerfRunner = {
  runnerId: Id;
  runMs: number;
  dam: number;
  stints: number;
  paceMsPerKm: number | null;
  onNow: boolean;
  /** Sur le tapis : depuis quand il y est. Au repos : depuis quand il en est descendu. `null` : jamais couru. */
  sinceAt: number | null;
  /** Fin de son dernier relais terminé. */
  lastOffAt: number | null;
  missingMs: number;
  level: Level;
  flags: BalanceFlag['kind'][];
};

export type PerfTeam = {
  teamId: Id;
  rank: number;
  totalDam: number;
  gapDam: number;
  paused: boolean;
  currentRunnerId: Id | null;
  currentSince: number | null;
  minMs: number;
  /** Coureurs qui ont atteint le minimum, sur le nombre de coureurs. */
  reached: number;
  count: number;
  /** Temps de course qu'il faut encore, tous coureurs confondus, pour que chacun ait son minimum. */
  needMs: number;
  feasible: boolean;
  level: Level;
  runners: PerfRunner[];
};

export type Board = {
  teams: PerfTeam[];
  remainingMs: number;
  /** Heure du rappel avant la fin, ou `null` sans rappel. */
  warnAt: number | null;
  runners: number;
  reached: number;
  notRun: number;
  /** Coureurs à faire courir tout de suite (`warn`) ou déjà hors d'atteinte (`late`). */
  alerts: number;
};

const ORDER: Level[] = ['ok', 'short', 'warn', 'late'];
const worst = (a: Level, b: Level): Level => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);

function levelOf(missingMs: number, flags: BalanceFlag['kind'][]): Level {
  if (flags.includes('underMin')) return 'late';
  if (flags.includes('endShort') || flags.includes('notRun')) return 'warn';
  return missingMs > 0 ? 'short' : 'ok';
}

/** Le tableau de la page Performances : par équipe, chaque coureur, son temps couru face au minimum et ses alertes. */
export function performanceBoard(settings: Settings, race: Race, teams: Team[], runners: Runner[], flags: BalanceFlag[], now: number): Board {
  const live = teams.filter((t) => !t.archived);
  const ranks = new Map(ranking(race, live).map((r) => [r.teamId, r]));
  const stats = new Map(runnerStats(race, runners).map((s) => [s.runnerId, s]));
  const rows = new Map(balanceRows(settings, race, runners, now).map((b) => [b.teamId, b]));
  const flagsOf = (id: Id) => flags.filter((f) => f.runnerId === id).map((f) => f.kind);
  const remainingMs = Math.max(0, race.endAt - Math.max(now, race.startedAt ?? settings.startAt));

  const out: PerfTeam[] = live.map((t) => {
    const T = race.teams[t.id];
    const row = rows.get(t.id);
    const lastOff = new Map<Id, number>();
    for (const s of T?.stints ?? []) if (s.endAt !== null) lastOff.set(s.runnerId, Math.max(lastOff.get(s.runnerId) ?? 0, s.endAt));
    const list: PerfRunner[] = (row?.runners ?? []).map((b) => {
      const s = stats.get(b.runnerId);
      const onNow = T?.currentRunnerId === b.runnerId;
      const f = flagsOf(b.runnerId);
      const off = lastOff.get(b.runnerId) ?? null;
      return {
        runnerId: b.runnerId, runMs: b.runMs, dam: s?.dam ?? 0, stints: s?.stints ?? 0,
        paceMsPerKm: s ? paceMsPerKm(s.dam, s.runMs) : null,
        onNow, sinceAt: onNow ? T?.currentSince ?? null : off, lastOffAt: off,
        missingMs: b.missingMs, level: levelOf(b.missingMs, f), flags: f,
      };
    });
    const rank = ranks.get(t.id);
    return {
      teamId: t.id, rank: rank?.rank ?? 0, totalDam: rank?.totalDam ?? 0, gapDam: rank?.gapDam ?? 0,
      paused: T?.paused ?? false, currentRunnerId: T?.currentRunnerId ?? null, currentSince: T?.currentSince ?? null,
      minMs: row?.minMs ?? 0, reached: list.filter((r) => r.missingMs === 0).length, count: list.length,
      needMs: row?.needMs ?? 0, feasible: row?.feasible ?? true,
      level: list.reduce<Level>((l, r) => worst(l, r.level), 'ok'),
      runners: list,
    };
  });
  out.sort((a, b) => a.rank - b.rank);

  const all = out.flatMap((t) => t.runners);
  return {
    teams: out,
    remainingMs,
    warnAt: alertDelays(settings).warnBeforeMs > 0 && settings.balance.minRunMin > 0 ? race.endAt - alertDelays(settings).warnBeforeMs : null,
    runners: all.length,
    reached: all.filter((r) => r.missingMs === 0).length,
    notRun: all.filter((r) => r.stints === 0).length,
    alerts: all.filter((r) => r.level === 'warn' || r.level === 'late').length,
  };
}
