import { describe, expect, it } from 'vitest';
import { computeRace } from '@/core/race';
import { simulate } from '@/core/simulate';
import { runnerStats } from '@/core/stats';
import type { Action, RaceData } from '@/core/types';
import { HOUR, T0, runner, settings, team } from './helpers';

const teams = ['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) => team(id, i));
const runners = teams.flatMap((t, i) => Array.from({ length: 6 + (i % 3) }, (_, k) => runner(`${t.id}${k}`, t.id, k)));
const data: RaceData = { version: 1, settings, teams, runners, media: [], referees: [], nudges: [], proofs: [], actions: [] };
const asActions = (list: ReturnType<typeof simulate>): Action[] => list.map((a, i) => ({ ...a, seq: i + 1, receivedAt: a.at, actor: 'referee' }) as Action);

describe('course fictive', () => {
  it('même graine, mêmes actions', () => {
    expect(simulate(data, T0 + 12 * HOUR, 7)).toEqual(simulate(data, T0 + 12 * HOUR, 7));
    expect(simulate(data, T0 + 12 * HOUR, 8)).not.toEqual(simulate(data, T0 + 12 * HOUR, 7));
  });

  it('douze heures crédibles : pas d’alerte, 100 à 190 km par équipe, tout le monde court', () => {
    const acts = asActions(simulate(data, T0 + 12 * HOUR, 7));
    const race = computeRace(settings, teams, acts, T0 + 12 * HOUR);
    for (const t of teams) {
      expect(race.teams[t.id].anomalies).toEqual([]);
      expect(race.teams[t.id].totalDam).toBeGreaterThanOrEqual(10_000);
      expect(race.teams[t.id].totalDam).toBeLessThanOrEqual(19_000);
    }
    for (const s of runnerStats(race, runners)) expect(s.stints).toBeGreaterThanOrEqual(1);
    expect(race.startedAt).toBe(T0);
  });

  it("s'arrête à l'instant demandé", () => {
    const acts = simulate(data, T0 + 3 * HOUR, 7);
    expect(Math.max(...acts.map((a) => a.at))).toBeLessThanOrEqual(T0 + 3 * HOUR);
    expect(computeRace(settings, teams, asActions(acts), T0 + 3 * HOUR).status).toBe('running');
  });

  it('contient une pause générale refermée et une annulation', () => {
    const acts = simulate(data, T0 + 12 * HOUR, 7);
    expect(acts.filter((a) => a.kind === 'pause' && !('teamId' in a && a.teamId)).length).toBe(1);
    expect(acts.filter((a) => a.kind === 'resume').length).toBe(1);
    expect(acts.filter((a) => a.kind === 'void').length).toBe(1);
  });

  it('identifiants uniques et valables pour le serveur', () => {
    const ids = simulate(data, T0 + 12 * HOUR, 7).map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it('avant le départ : seulement les relevés de départ', () => {
    const acts = simulate(data, T0 - 60_000, 7);
    expect(acts.every((a) => a.kind === 'reading')).toBe(true);
    expect(acts).toHaveLength(6);
  });
});
