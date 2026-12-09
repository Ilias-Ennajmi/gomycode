import { describe, expect, it } from 'vitest';
import { performanceBoard } from '@/core/performance';
import { computeRace } from '@/core/race';
import { balanceFlags } from '@/core/stats';
import { HOUR, maker, MIN, reading, runner, settings, T0, team } from './helpers';

const teams = [team('A', 0), team('B', 1)];
const runners = [runner('a0', 'A', 0), runner('a1', 'A', 1), runner('a2', 'A', 2), runner('b0', 'B', 0), runner('b1', 'B', 1)];

/** A : a0 de 8 h à 9 h 30, a1 depuis 9 h 30, a2 jamais. B : b0 seul depuis le départ, plus loin. */
function board(at: number) {
  const mk = maker();
  const actions = [
    mk({ kind: 'start' }, T0),
    mk(reading('A', 'a0', 0), T0), mk(reading('B', 'b0', 0), T0),
    mk(reading('A', 'a1', 1500), T0 + 1.5 * HOUR),
    mk(reading('B', 'b0', 2000), T0 + 1.5 * HOUR),
  ];
  const race = computeRace(settings, teams, actions, at);
  return performanceBoard(settings, race, teams, runners, balanceFlags(settings, race, runners, at), at);
}

describe('page Performances', () => {
  it('classe les équipes et donne, pour chaque coureur, son temps, sa distance et où il en est', () => {
    const b = board(T0 + 2 * HOUR);
    expect(b.teams.map((t) => [t.teamId, t.rank])).toEqual([['B', 1], ['A', 2]]);
    const A = b.teams[1];
    expect(A).toMatchObject({ minMs: 60 * MIN, reached: 1, count: 3, currentRunnerId: 'a1', currentSince: T0 + 1.5 * HOUR, level: 'short' });
    const [a0, a1, a2] = A.runners;
    expect(a0).toMatchObject({ runMs: 1.5 * HOUR, dam: 1500, stints: 1, onNow: false, sinceAt: T0 + 1.5 * HOUR, lastOffAt: T0 + 1.5 * HOUR, missingMs: 0, level: 'ok' });
    expect(a0.paceMsPerKm).toBe(6 * MIN);
    expect(a1).toMatchObject({ runMs: 30 * MIN, onNow: true, sinceAt: T0 + 1.5 * HOUR, missingMs: 30 * MIN, level: 'short' });
    expect(a2).toMatchObject({ runMs: 0, stints: 0, sinceAt: null, lastOffAt: null, missingMs: 60 * MIN, level: 'short' });
    expect(b).toMatchObject({ runners: 5, reached: 2, notRun: 2, alerts: 0, warnAt: T0 + 10 * HOUR });
  });

  it('fait remonter les alertes : à faire courir, puis hors d’atteinte', () => {
    const late = board(T0 + 10.5 * HOUR);
    const A = late.teams.find((t) => t.teamId === 'A')!;
    expect(A.runners.map((r) => r.level)).toEqual(['ok', 'ok', 'warn']);
    expect(A.runners[2].flags).toEqual(['notRun', 'endShort']);
    expect(A.level).toBe('warn');
    const B = late.teams.find((t) => t.teamId === 'B')!;
    expect(B.runners[1]).toMatchObject({ runnerId: 'b1', level: 'warn' });

    const tooLate = board(T0 + 11.5 * HOUR);
    expect(tooLate.teams.find((t) => t.teamId === 'A')!.runners[2].level).toBe('late');
    expect(tooLate.alerts).toBe(2);
  });

  it('sans minimum, tout le monde est en règle et il n’y a pas de rappel', () => {
    const off = { ...settings, balance: { ...settings.balance, minRunMin: 0 } };
    const mk = maker();
    const race = computeRace(off, teams, [mk({ kind: 'start' }, T0), mk(reading('A', 'a0', 0), T0)], T0 + HOUR);
    const b = performanceBoard(off, race, teams, runners, balanceFlags(off, race, runners, T0 + HOUR), T0 + HOUR);
    expect(b.warnAt).toBeNull();
    expect(b.reached).toBe(5);
    expect(b.teams.every((t) => t.level === 'ok')).toBe(true);
  });
});
