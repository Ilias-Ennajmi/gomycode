import { lastPublish, publishCuts, publishedActions, publishTimes } from './publish';
import { computeRace, type Race } from './race';
import { hourBoards, hourly, moments, publishMoments, ranking, records, runnerStats, type HourBoard, type Moment, type Records } from './stats';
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
  /** Heure de la dernière publication des chiffres. `null` : rien n'a encore été publié. */
  publishedAt: number | null;
};

export function buildSnapshot(data: RaceData, now: number): PublicSnapshot {
  const { settings: s, teams, runners } = data;
  // Deux courses : la complète, pour ce qui se voit en direct (coureur sur le tapis, pauses) ; la publiée,
  // pour tout ce qui porte une distance. Chaque équipe y est figée à l'heure de sa dernière publication.
  const full = computeRace(s, teams, data.actions, now);
  const times = publishTimes(data.actions);
  const race = computeRace(s, teams, publishedActions(data.actions), now, times);
  const last = lastPublish(data.actions);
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
      const L = full.teams[r.teamId];
      return {
        id: t.id, name: t.name, color: t.color, logoId: t.logoId, treadmill: t.treadmill,
        rank: r.rank, totalDam: r.totalDam, gapDam: r.gapDam,
        currentRunnerId: L?.currentRunnerId ?? null, currentSince: L?.currentSince ?? null, paused: L?.paused ?? false, lastReadingAt: T.lastReadingAt,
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
    moments: screenMoments(data, shownTeams, race, last, now),
    records: records(race),
    hourly: hourly(race, shownTeams, now),
    media: [...data.media].sort((a, b) => a.sort - b.sort),
    combinedDam: rows.reduce((n, r) => n + Math.max(0, r.totalDam), 0),
    hours: { current: hours.current, wins: hours.wins },
    publishedAt: last?.at ?? null,
  };
}

/**
 * Les temps forts de l'écran. Ceux de l'horloge (chaque heure, dernière heure) tombent à leur heure.
 * Ceux qui viennent des distances n'existent qu'à la publication qui les révèle, et sont datés d'elle :
 * on annonce le changement net du classement, pas le détail du quart d'heure.
 */
function screenMoments(data: RaceData, teams: Team[], race: Race, last: ReturnType<typeof lastPublish>, now: number): Moment[] {
  const s = data.settings;
  const all = moments(s, teams, race, now);
  const out = all.filter((m) => m.kind === 'hour' || m.kind === 'finalHour');
  if (!last) return out;
  const before = computeRace(s, teams, publishedActions(data.actions, publishCuts(data.actions, last.seq)), now);
  const had = new Set(moments(s, teams, before, now).filter((m) => m.kind === 'hourWin').map((m) => m.id));
  for (const m of all) if (m.kind === 'hourWin') out.push(had.has(m.id) ? m : { ...m, at: Math.max(m.at, last.at) });
  out.push(...publishMoments(s, teams, before, race, last.at, last.seq));
  return out.sort((a, b) => a.at - b.at);
}
