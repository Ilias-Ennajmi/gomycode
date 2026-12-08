import type { Race } from './race';
import { ranking, records, runnerStats, type RankRow, type Records } from './stats';
import type { Id, Runner, Team } from './types';

export type RunnerResult = {
  runnerId: Id;
  teamId: Id;
  firstName: string;
  lastName: string;
  teamName: string;
  teamColor: string;
  dam: number;
  runMs: number;
  stints: number;
  bestPaceMsPerKm: number | null;
  sharePct: number;
  /** Rang du coureur dans son équipe, à la distance. `null` s'il n'a pas couru. */
  rankInTeam: number | null;
  teamRunners: number;
  teamRank: number;
  teamCount: number;
  teamDam: number;
};

/** La fiche d'un coureur après la course, pour sa page et son image à partager. */
export function runnerResult(race: Race, teams: Team[], runners: Runner[], runnerId: Id): RunnerResult | null {
  const r = runners.find((x) => x.id === runnerId && !x.archived);
  const t = r && teams.find((x) => x.id === r.teamId);
  if (!r || !t) return null;
  const mates = runners.filter((x) => x.teamId === t.id && !x.archived);
  const stats = runnerStats(race, mates).filter((s) => s.teamId === t.id);
  const me = stats.find((s) => s.runnerId === r.id)!;
  const ran = stats.filter((s) => s.stints > 0).sort((a, b) => b.dam - a.dam);
  const pos = ran.findIndex((s) => s.dam === me.dam);
  const rows = ranking(race, teams);
  const row = rows.find((x) => x.teamId === t.id);
  return {
    runnerId: r.id, teamId: t.id, firstName: r.firstName, lastName: r.lastName, teamName: t.name, teamColor: t.color,
    dam: me.dam, runMs: me.runMs, stints: me.stints, bestPaceMsPerKm: me.bestPaceMsPerKm, sharePct: me.sharePct,
    rankInTeam: me.stints > 0 ? pos + 1 : null, teamRunners: mates.length,
    teamRank: row?.rank ?? rows.length, teamCount: rows.length, teamDam: row?.totalDam ?? 0,
  };
}

export type EventSummary = {
  totalDam: number;
  teams: number;
  runners: number;
  runnersRan: number;
  relays: number;
  runMs: number;
  top: RankRow[];
  topRunners: { runnerId: Id; teamId: Id; dam: number }[];
  records: Records;
};

/** Les chiffres de toute la course, pour la synthèse partenaires. */
export function eventSummary(race: Race, teams: Team[], runners: Runner[]): EventSummary {
  const top = ranking(race, teams);
  const live = runners.filter((r) => !r.archived);
  const stats = runnerStats(race, live);
  let relays = 0;
  let runMs = 0;
  for (const T of Object.values(race.teams)) {
    relays += Math.max(0, T.stints.length - 1);
    runMs += T.stints.reduce((n, s) => n + s.runMs, 0);
  }
  return {
    totalDam: top.reduce((n, r) => n + r.totalDam, 0),
    teams: top.length,
    runners: live.length,
    runnersRan: stats.filter((s) => s.stints > 0).length,
    relays,
    runMs,
    top,
    topRunners: stats.filter((s) => s.dam > 0).sort((a, b) => b.dam - a.dam).slice(0, 5).map((s) => ({ runnerId: s.runnerId, teamId: s.teamId, dam: s.dam })),
    records: records(race),
  };
}
