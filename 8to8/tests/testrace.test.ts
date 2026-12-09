import { describe, expect, it } from 'vitest';
import { buildTestRace, normalizeSetup } from '@/core/testrace';

describe('course de test', () => {
  it('invente les équipes, les coureurs et les arbitres demandés', () => {
    const r = buildTestRace(normalizeSetup({ teams: 4, runners: 6, referees: 4 }), 'x');
    expect(r.teams.map((t) => t.treadmill)).toEqual([1, 2, 3, 4]);
    expect(new Set(r.teams.map((t) => t.name)).size).toBe(4);
    expect(r.runners).toHaveLength(24);
    expect(r.runners.filter((x) => x.teamId === r.teams[2].id)).toHaveLength(6);
    expect(r.referees.map((a) => a.teamId)).toEqual(r.teams.map((t) => t.id));
  });

  it('met les arbitres en trop en double sur les premiers tapis', () => {
    const r = buildTestRace(normalizeSetup({ teams: 2, runners: 3, referees: 3 }), 'x');
    expect(r.referees.map((a) => a.teamId)).toEqual([r.teams[0].id, r.teams[1].id, r.teams[0].id]);
  });

  it('garde des noms uniques au-delà de la liste', () => {
    const r = buildTestRace(normalizeSetup({ teams: 12, runners: 1, referees: 24 }), 'x');
    expect(new Set(r.teams.map((t) => t.name)).size).toBe(12);
    expect(new Set(r.referees.map((a) => a.name)).size).toBe(24);
    expect(new Set(r.runners.map((x) => x.id)).size).toBe(12);
  });

  it('ramène les nombres dans des bornes raisonnables', () => {
    expect(normalizeSetup({ teams: 0, runners: 99, referees: -3, minutes: 1 })).toMatchObject({ teams: 1, runners: 16, referees: 0, minutes: 5 });
    expect(normalizeSetup({ teams: Number.NaN })).toMatchObject({ teams: 1 });
  });
});
