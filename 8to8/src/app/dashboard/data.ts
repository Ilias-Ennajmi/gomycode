import 'server-only';
import { paceMsPerKm } from '@/core/km';
import { alarmItems } from '@/core/alarms';
import { runAutoPublish } from '@/core/api';
import { lastPublish, publishedActions, publishTimes } from '@/core/publish';
import { computeRace } from '@/core/race';
import { currentRound, roundRows } from '@/core/rounds';
import { balanceFlags, balanceRows, hourly, ranking, runnerStats } from '@/core/stats';
import { requireRole } from '@/core/session';
import { loadForRequest } from '@/core/load';
import { getStore } from '@/core/store';

/** Tout ce que montrent le tableau de bord, les résultats et les exports, calculé d'un seul coup. */
export async function loadDashboard() {
  // Les pages et l'export vérifient déjà : le contrôle est répété ici pour qu'aucun appel futur ne l'oublie.
  await requireRole('admin');
  const store = getStore();
  const now = Date.now();
  // Le filet de sécurité tourne aussi quand seul le tableau de bord est ouvert.
  const wrote = await runAutoPublish(store, now);
  // Une seule lecture par page, partagée avec l'en-tête, sauf si une publication vient d'être écrite.
  const data = wrote ? await store.load() : await loadForRequest();
  const race = computeRace(data.settings, data.teams, data.actions, now);
  const published = computeRace(data.settings, data.teams, publishedActions(data.actions), now, publishTimes(data.actions));
  const k = currentRound(data.settings, now);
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
  const rowsNow = k === null ? [] : roundRows(data, race, published, k, now);
  const flags = balanceFlags(data.settings, race, data.runners, now);
  return {
    data, now, race, published, teams,
    round: { k, rows: rowsNow },
    alarms: alarmItems(data.settings, race, data.teams, data.runners, rowsNow, flags, now),
    lastPublishAt: lastPublish(data.actions)?.at ?? null, stats, runnerById, teamById,
    balance: balanceRows(data.settings, race, data.runners, now),
    flags,
    curves: hourly(race, teams.map((t) => t.team), now),
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
