import { describe, expect, it } from 'vitest';
import { computeRace } from '@/core/race';
import { MIN, T0, maker, settings, team } from './helpers';

const teams = [team('A')];

describe('changement de coureur sans relevé', () => {
  it('partage la distance du relevé suivant au prorata du temps couru', () => {
    const a = maker();
    const actions = [
      a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 0 }, T0 - MIN),
      a({ kind: 'start' }, T0),
      a({ kind: 'switch', teamId: 'A', runnerId: 'r2' }, T0 + 10 * MIN),
      a({ kind: 'reading', teamId: 'A', runnerId: 'r2', dam: 300 }, T0 + 15 * MIN),
    ];
    const T = computeRace(settings, teams, actions, T0 + 15 * MIN).teams.A;
    expect(T.totalDam).toBe(300);
    expect(T.stints.map((s) => [s.runnerId, s.dam])).toEqual([['r1', 200], ['r2', 100]]);
    expect(T.currentRunnerId).toBe('r2');
    expect(T.currentSince).toBe(T0 + 10 * MIN);
  });

  it('garde le total exact au décamètre près, sur plusieurs relais entre deux relevés', () => {
    const a = maker();
    const actions = [
      a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 0 }, T0 - MIN),
      a({ kind: 'start' }, T0),
      a({ kind: 'switch', teamId: 'A', runnerId: 'r2' }, T0 + 5 * MIN),
      a({ kind: 'switch', teamId: 'A', runnerId: 'r3' }, T0 + 10 * MIN),
      a({ kind: 'reading', teamId: 'A', runnerId: 'r3', dam: 301 }, T0 + 15 * MIN),
    ];
    const T = computeRace(settings, teams, actions, T0 + 15 * MIN).teams.A;
    expect(T.stints.reduce((n, s) => n + s.dam, 0)).toBe(301);
    expect(T.stints.map((s) => s.dam).sort()).toEqual([100, 100, 101]);
  });

  it('ne compte pas le temps de pause dans le partage', () => {
    const a = maker();
    const actions = [
      a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 0 }, T0 - MIN),
      a({ kind: 'start' }, T0),
      a({ kind: 'pause', teamId: 'A' }, T0 + 2 * MIN),
      a({ kind: 'resume', teamId: 'A' }, T0 + 8 * MIN),
      a({ kind: 'switch', teamId: 'A', runnerId: 'r2' }, T0 + 10 * MIN),
      a({ kind: 'reading', teamId: 'A', runnerId: 'r2', dam: 200 }, T0 + 14 * MIN),
    ];
    const T = computeRace(settings, teams, actions, T0 + 14 * MIN).teams.A;
    // r1 : 4 min courues (0-2 et 8-10), r2 : 4 min.
    expect(T.stints.map((s) => s.dam)).toEqual([100, 100]);
  });

  it('un changement annulé rend toute la distance au coureur précédent', () => {
    const a = maker();
    const sw = a({ kind: 'switch', teamId: 'A', runnerId: 'r2' }, T0 + 10 * MIN);
    const actions = [
      a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 0 }, T0 - MIN),
      a({ kind: 'start' }, T0),
      sw,
      a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 300 }, T0 + 15 * MIN),
      a({ kind: 'void', target: sw.id }, T0 + 16 * MIN),
    ];
    const T = computeRace(settings, teams, actions, T0 + 16 * MIN).teams.A;
    expect(T.stints.map((s) => [s.runnerId, s.dam])).toEqual([['r1', 300]]);
  });

  it('un changement vers le même coureur ne crée pas de relais', () => {
    const a = maker();
    const actions = [
      a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 0 }, T0 - MIN),
      a({ kind: 'start' }, T0),
      a({ kind: 'switch', teamId: 'A', runnerId: 'r1' }, T0 + 5 * MIN),
    ];
    expect(computeRace(settings, teams, actions, T0 + 6 * MIN).teams.A.stints).toHaveLength(1);
  });

  it('l’ancienne façon (relevé avec un autre coureur) marche toujours', () => {
    const a = maker();
    const actions = [
      a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 0 }, T0 - MIN),
      a({ kind: 'start' }, T0),
      a({ kind: 'reading', teamId: 'A', runnerId: 'r2', dam: 250 }, T0 + 12 * MIN),
      a({ kind: 'reading', teamId: 'A', runnerId: 'r2', dam: 400 }, T0 + 20 * MIN),
    ];
    const T = computeRace(settings, teams, actions, T0 + 20 * MIN).teams.A;
    expect(T.stints.map((s) => [s.runnerId, s.dam])).toEqual([['r1', 250], ['r2', 150]]);
  });
});
