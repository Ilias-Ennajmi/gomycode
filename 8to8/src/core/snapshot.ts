import { computeRace, type Race } from './race';
import { hourBoards, hourly, moments, ranking, records, runnerStats, type HourBoard, type Moment, type Records } from './stats';
import type { Id, Media, RaceData, Runner, Settings, Team } from './types';

export type SnapTeam = Pick<Team, 'id' | 'name' | 'color' | 'logoId' | 'treadmill'> & {
  rank: number;
  totalDam: number;
  gapDam: number;
  currentRunnerId: Id | null;
  currentSince: number | null;
  paused: boolean;
  lastReadingAt: number | null;
};

export type SnapRunner = Pick<Runner, 'id' | 'teamId' | 'firstName' | 'lastName' | 'bib' | 'photoId'> & {
  dam: number;
  runMs: number;
  stints: number;
};

/** Ce que voient l'écran public et les téléphones : aucun numéro, aucune donnée privée. */
export type PublicSnapshot = {
  v: number;
  serverNow: number;
  settings: Pick<Settings, 'name' | 'startAt' | 'endAt' | 'brand' | 'screen' | 'milestoneDam'>;
  status: Race['status'];
  startedAt: number | null;
  globalPaused: boolean;
  teams: SnapTeam[];
  runners: SnapRunner[];
  moments: Moment[];
  records: Records;
  hourly: ReturnType<typeof hourly>;
  media: Media[];
  combinedDam: number;
  /** Le sprint de l'heure : l'heure en cours, et le nombre d'heures gagnées par équipe. */
  hours: { current: HourBoard | null; wins: Record<Id, number> };
};

export function buildSnapshot(data: RaceData, now: number): PublicSnapshot {
  const { settings: s, teams, runners } = data;
  const race = computeRace(s, teams, data.actions, now);
  const byId = new Map(teams.map((t) => [t.id, t]));
  const rows = ranking(race, teams);
  const stats = new Map(runnerStats(race, runners).map((x) => [x.runnerId, x]));
  const shown = new Set(rows.map((r) => r.teamId));
  const shownTeams = teams.filter((t) => shown.has(t.id));
  const hours = hourBoards(race, shownTeams, now);

  return {
    v: data.version,
    serverNow: now,
    settings: { name: s.name, startAt: s.startAt, endAt: s.endAt, brand: s.brand, screen: s.screen, milestoneDam: s.milestoneDam },
    status: race.status,
    startedAt: race.startedAt,
    globalPaused: race.globalPaused,
    teams: rows.map((r) => {
      const t = byId.get(r.teamId) as Team;
      const T = race.teams[r.teamId];
      return {
        id: t.id, name: t.name, color: t.color, logoId: t.logoId, treadmill: t.treadmill,
        rank: r.rank, totalDam: r.totalDam, gapDam: r.gapDam,
        currentRunnerId: T.currentRunnerId, currentSince: T.currentSince, paused: T.paused, lastReadingAt: T.lastReadingAt,
      };
    }),
    runners: runners
      .filter((r) => shown.has(r.teamId) && (!r.archived || (stats.get(r.id)?.stints ?? 0) > 0))
      .sort((a, b) => a.sort - b.sort)
      .map((r) => {
        const st = stats.get(r.id);
        return {
          id: r.id, teamId: r.teamId, firstName: r.firstName, lastName: r.lastName, bib: r.bib, photoId: r.photoId,
          dam: st?.dam ?? 0, runMs: st?.runMs ?? 0, stints: st?.stints ?? 0,
        };
      }),
    moments: moments(s, shownTeams, race, now),
    records: records(race),
    hourly: hourly(race, shownTeams, now),
    media: [...data.media].sort((a, b) => a.sort - b.sort),
    combinedDam: rows.reduce((n, r) => n + Math.max(0, r.totalDam), 0),
    hours: { current: hours.current, wins: hours.wins },
  };
}
