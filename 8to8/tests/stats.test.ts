import { describe, expect, it } from 'vitest';
import { computeRace } from '@/core/race';
import { balanceFlags, freshMoments, hourly, moments, ranking, records, runnerStats, type Moment } from '@/core/stats';
import { buildSnapshot } from '@/core/snapshot';
import type { Action, RaceData } from '@/core/types';
import { HOUR, MIN, T0, maker, reading, runner, settings, team } from './helpers';

const teams = [team('A', 0), team('B', 1), team('C', 2)];

function start(a: ReturnType<typeof maker>): Action[] {
  return [a(reading('A', 'a1', 0), T0), a(reading('B', 'b1', 0), T0), a(reading('C', 'c1', 0), T0), a({ kind: 'start' }, T0)];
}

describe('classement', () => {
  it('égalité = même rang, le suivant saute un rang', () => {
    const a = maker();
    const race = computeRace(settings, teams, [
      ...start(a),
      a(reading('A', 'a1', 500), T0 + 30 * MIN),
      a(reading('B', 'b1', 500), T0 + 30 * MIN),
      a(reading('C', 'c1', 420), T0 + 30 * MIN),
    ], T0 + HOUR);
    const rows = ranking(race, teams);
    expect(rows.map((r) => [r.teamId, r.rank, r.gapDam])).toEqual([['A', 1, 0], ['B', 1, 0], ['C', 3, 80]]);
  });

  it("une équipe archivée sans distance n'apparaît pas", () => {
    const race = computeRace(settings, teams, [], T0);
    expect(ranking(race, [...teams, { ...team('Z', 9), archived: true }]).map((r) => r.teamId)).toEqual(['A', 'B', 'C']);
  });
});

describe('moments', () => {
  const build = () => {
    const a = maker();
    return [
      ...start(a),
      a(reading('A', 'a1', 400), T0 + 30 * MIN),
      a(reading('B', 'b1', 300), T0 + 31 * MIN),
      a(reading('B', 'b1', 700), T0 + 60 * MIN + 1000),
    ];
  };

  it('un dépassement donne un seul moment, stable', () => {
    const acts = build();
    const race = computeRace(settings, teams, acts, T0 + 61 * MIN);
    const m = moments(settings, teams, race, T0 + 61 * MIN).filter((x) => x.kind === 'overtake');
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ teamId: 'B', otherTeamId: 'A', at: T0 + 60 * MIN + 1000 });
    const again = moments(settings, teams, computeRace(settings, teams, acts, T0 + 61 * MIN), T0 + 61 * MIN);
    expect(again.map((x) => x.id)).toEqual(moments(settings, teams, race, T0 + 61 * MIN).map((x) => x.id));
  });

  it('pas de dépassement au tout premier relevé', () => {
    const a = maker();
    const acts = [...start(a), a(reading('C', 'c1', 100), T0 + 5 * MIN)];
    const race = computeRace(settings, teams, acts, T0 + 6 * MIN);
    expect(moments(settings, teams, race, T0 + 6 * MIN).filter((x) => x.kind === 'overtake')).toEqual([]);
  });

  it('paliers : un par tranche franchie, deux si un relevé en franchit deux', () => {
    const a = maker();
    const s = { ...settings, maxJumpDam: 99999 };
    const acts = [...start(a), a(reading('A', 'a1', 2600), T0 + 3 * HOUR), a(reading('A', 'a1', 7600), T0 + 8 * HOUR)];
    const race = computeRace(s, teams, acts, T0 + 9 * HOUR);
    const m = moments(s, teams, race, T0 + 9 * HOUR).filter((x) => x.kind === 'teamMilestone');
    expect(m.map((x) => [x.teamId, x.dam])).toEqual([['A', 2500], ['A', 5000], ['A', 7500]]);
  });

  it('heures pleines et dernière heure', () => {
    const a = maker();
    const race = computeRace(settings, teams, start(a), T0 + 11 * HOUR + MIN);
    const m = moments(settings, teams, race, T0 + 11 * HOUR + MIN);
    expect(m.filter((x) => x.kind === 'hour').map((x) => x.hour)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(m.filter((x) => x.kind === 'finalHour')).toEqual([{ id: 'fh', at: T0 + 11 * HOUR, kind: 'finalHour' }]);
  });
});

describe('coureurs', () => {
  const rs = [runner('a1', 'A'), runner('a2', 'A'), runner('a3', 'A'), runner('b1', 'B')];
  const acts = () => {
    const a = maker();
    return [
      ...start(a),
      a(reading('A', 'a2', 690), T0 + 60 * MIN),
      a(reading('A', 'a1', 1000), T0 + 90 * MIN),
      a(reading('A', 'a2', 1310), T0 + 120 * MIN),
    ];
  };

  it('distance, relais et part de chacun', () => {
    const race = computeRace(settings, teams, acts(), T0 + 5 * HOUR);
    const st = runnerStats(race, rs);
    const a1 = st.find((x) => x.runnerId === 'a1')!;
    expect(a1).toMatchObject({ dam: 1000, stints: 2, longestStintDam: 690 });
    expect(a1.sharePct).toBeCloseTo((1000 / 1310) * 100, 5);
    expect(st.filter((x) => x.teamId === 'A').reduce((s, x) => s + x.sharePct, 0)).toBeCloseTo(100, 5);
    expect(st.find((x) => x.runnerId === 'a3')).toMatchObject({ dam: 0, stints: 0, sharePct: 0 });
  });

  it("alerte de part au-dessus du plafond, pas à égalité", () => {
    const race = computeRace(settings, teams, acts(), T0 + 5 * HOUR);
    const at = (pct: number) => balanceFlags({ ...settings, balance: { ...settings.balance, maxSharePct: pct } }, race, rs, T0 + 5 * HOUR);
    const share = (1000 / 1310) * 100;
    expect(at(share).filter((f) => f.kind === 'overShare')).toEqual([]);
    expect(at(share - 1).filter((f) => f.kind === 'overShare')).toEqual([{ teamId: 'A', runnerId: 'a1', kind: 'overShare' }]);
  });

  it("« n'a pas couru » seulement après le délai", () => {
    const race = computeRace(settings, teams, acts(), T0 + 5 * HOUR);
    const notRun = (now: number) => balanceFlags(settings, race, rs, now).filter((f) => f.kind === 'notRun').map((f) => f.runnerId);
    expect(notRun(T0 + 3 * HOUR)).toEqual([]);
    expect(notRun(T0 + 4 * HOUR)).toEqual(['a3']);
  });

  it('records', () => {
    const race = computeRace(settings, teams, acts(), T0 + 5 * HOUR);
    const r = records(race);
    expect(r.longestStint).toEqual({ runnerId: 'a1', dam: 690 });
    expect(r.mostStints).toEqual({ runnerId: 'a1', n: 2 });
    expect(r.fastestStint?.runnerId).toBe('a1');
  });

  it('courbe par équipe', () => {
    const race = computeRace(settings, teams, acts(), T0 + 5 * HOUR);
    const A = hourly(race, teams, T0 + 5 * HOUR).find((h) => h.teamId === 'A')!;
    expect(A.points[0]).toEqual({ t: T0, dam: 0 });
    expect(A.points.map((p) => p.dam)).toEqual([0, 690, 1000, 1310, 1310]);
    expect(A.points.at(-1)!.t).toBe(T0 + 5 * HOUR);
  });
});

describe('instantané public', () => {
  it('ne contient aucun téléphone et garde un coureur archivé qui a couru', () => {
    const a = maker();
    const data: RaceData = {
      version: 7,
      settings,
      teams,
      runners: [{ ...runner('a1', 'A'), archived: true }, { ...runner('a2', 'A'), archived: true }, runner('b1', 'B')],
      media: [],
      actions: [...start(a), a(reading('A', 'a1', 300), T0 + 20 * MIN)],
    };
    const snap = buildSnapshot(data, T0 + 30 * MIN);
    expect(JSON.stringify(snap)).not.toMatch(/phone|0600000000/);
    expect(snap.runners.map((r) => r.id)).toEqual(['a1', 'b1']);
    expect(snap.v).toBe(7);
    expect(snap.combinedDam).toBe(300);
    expect(snap.teams[0]).toMatchObject({ id: 'A', rank: 1, totalDam: 300, currentRunnerId: 'a1' });
  });
});

describe("temps forts à l'écran", () => {
  const m = (id: string, at: number): Moment => ({ id, at, kind: 'overtake', teamId: 'A', otherTeamId: 'B' });
  it('ne montre que le neuf et le récent', () => {
    const seen = new Set(['old']);
    const now = T0 + 5 * HOUR;
    const list = [m('old', now - 1000), m('late', now - 62 * MIN), m('new', now - 20_000)];
    expect(freshMoments(list, seen, now).map((x) => x.id)).toEqual(['new']);
    expect([...seen].sort()).toEqual(['late', 'new', 'old']);
    expect(freshMoments(list, seen, now)).toEqual([]);
  });
});
