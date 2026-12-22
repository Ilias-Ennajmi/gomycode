import { describe, expect, it } from 'vitest';
import { computeRace } from '@/core/race';
import { eventSummary, runnerResult } from '@/core/share';
import { MIN, T0, maker, reading, runner, settings, team } from './helpers';

const teams = [team('A', 0), team('B', 1)];
const runners = [runner('a1', 'A', 0), runner('a2', 'A', 1), runner('a3', 'A', 2), runner('b1', 'B', 0), runner('b2', 'B', 1)];

function race() {
  const a = maker();
  const acts = [
    a(reading('A', 'a1', 0), T0), a(reading('B', 'b1', 0), T0), a({ kind: 'start' }, T0),
    a(reading('A', 'a2', 500), T0 + 30 * MIN), // a1 : 5 km en 30 min
    a(reading('B', 'b2', 400), T0 + 30 * MIN), // b1 : 4 km
    a(reading('A', 'a1', 700), T0 + 40 * MIN), // a2 : 2 km en 10 min
    a(reading('B', 'b1', 900), T0 + 60 * MIN), // b2 : 5 km
    a(reading('A', 'a2', 1100), T0 + 60 * MIN), // a1 : 4 km de plus
  ];
  return computeRace(settings, teams, acts, T0 + 60 * MIN);
}

describe('runnerResult', () => {
  it("donne la distance du coureur, son rang dans l'équipe et celui de l'équipe", () => {
    const r = runnerResult(race(), teams, runners, 'a1')!;
    expect(r).toMatchObject({
      firstName: 'a1', teamName: 'Équipe A', dam: 900, runMs: 50 * MIN, stints: 2,
      teamRank: 1, teamCount: 2, teamDam: 1100, rankInTeam: 1, teamRunners: 3,
    });
    expect(r.sharePct).toBeCloseTo((900 / 1100) * 100);
    expect(r.bestPaceMsPerKm).toBe(5 * MIN); // 4 km en 20 min
  });

  it("le rang dans l'équipe ne compte que ses coéquipiers", () => {
    // b1 et b2 (autre équipe) ont couru plus que a2 : ils ne doivent pas le faire reculer.
    expect(runnerResult(race(), teams, runners, 'a2')).toMatchObject({ dam: 200, rankInTeam: 2, teamRunners: 3 });
  });

  it('un coureur qui n’a pas couru a un résultat vide, sans rang', () => {
    expect(runnerResult(race(), teams, runners, 'a3')).toMatchObject({ dam: 0, stints: 0, rankInTeam: null });
  });

  it('inconnu ou archivé : rien', () => {
    expect(runnerResult(race(), teams, runners, 'zz')).toBeNull();
    expect(runnerResult(race(), teams, [{ ...runners[0], archived: true }], 'a1')).toBeNull();
  });
});

describe('eventSummary', () => {
  it('additionne la course entière', () => {
    const s = eventSummary(race(), teams, runners);
    expect(s).toMatchObject({ totalDam: 2000, teams: 2, runners: 5, runnersRan: 4, relays: 5 });
    expect(s.top.map((t) => t.teamId)).toEqual(['A', 'B']);
    expect(s.topRunners[0]).toMatchObject({ runnerId: 'a1', dam: 900 });
    expect(s.records.longestStint).toMatchObject({ runnerId: 'a1', dam: 500 });
  });
});
