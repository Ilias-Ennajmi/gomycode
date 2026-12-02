import 'server-only';
import { paceMsPerKm } from '@/core/km';
import { computeRace } from '@/core/race';
import { balanceFlags, hourly, ranking, runnerStats } from '@/core/stats';
import { getStore } from '@/core/store';

/** Tout ce que montrent le tableau de bord, les résultats et les exports, calculé d'un seul coup. */
export async function loadDashboard() {
  const data = await getStore().load();
  const now = Date.now();
  const race = computeRace(data.settings, data.teams, data.actions, now);
  const rows = ranking(race, data.teams);
  const teamById = new Map(data.teams.map((t) => [t.id, t]));
  const runnerById = new Map(data.runners.map((r) => [r.id, r]));
  const stats = runnerStats(race, data.runners);
  const teams = rows.map((r) => {
    const T = race.teams[r.teamId];
    const runMs = T.stints.reduce((n, s) => n + s.runMs, 0);
    const runDam = T.stints.reduce((n, s) => n + s.dam, 0);
    return { ...r, team: teamById.get(r.teamId)!, race: T, runMs, runDam, paceMs: paceMsPerKm(runDam, runMs), switches: Math.max(0, T.stints.length - 1) };
  });
  return {
    data, now, race, teams, stats, runnerById, teamById,
    flags: balanceFlags(data.settings, race, data.runners, now),
    curves: hourly(race, teams.map((t) => t.team), now),
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
