import { describe, expect, it } from 'vitest';
import { lastPublish, pendingActions, publishCuts, publishedActions, publishTimes } from '@/core/publish';
import { computeRace } from '@/core/race';
import { maker, MIN, reading, settings, T0, team } from './helpers';

const teams = [team('A', 0), team('B', 1)];
const total = (actions: ReturnType<ReturnType<typeof maker>>[], id: string, now = T0 + 60 * MIN) =>
  computeRace(settings, teams, publishedActions(actions), now).teams[id].totalDam;

describe('vue publiée', () => {
  it('ne compte que jusqu’au numéro publié', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'r1', 0), T0), mk(reading('A', 'r1', 200), T0 + 10 * MIN), mk(reading('A', 'r2', 450), T0 + 20 * MIN)];
    expect(total(a, 'A')).toBe(0);
    a.push(mk({ kind: 'publish', upTo: { A: 3 } }, T0 + 21 * MIN));
    expect(total(a, 'A')).toBe(200);
    expect(pendingActions(a).A.map((x) => x.seq)).toEqual([4]);
  });

  it('garde en attente un relevé saisi avant la publication mais arrivé après', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'r1', 0), T0), mk({ kind: 'publish', upTo: { A: 2 } }, T0 + 30 * MIN)];
    a.push(mk(reading('A', 'r1', 300), T0 + 10 * MIN));
    expect(total(a, 'A')).toBe(0);
    expect(pendingActions(a).A).toHaveLength(1);
  });

  it('une publication ne couvre jamais ce qui arrive après elle', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'r1', 0), T0), mk({ kind: 'publish', upTo: { A: 99 } }, T0 + MIN), mk(reading('A', 'r1', 300), T0 + 10 * MIN)];
    expect(publishCuts(a).A).toBe(3);
    expect(total(a, 'A')).toBe(0);
  });

  it('une correction d’un chiffre publié attend la publication suivante', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'r1', 0), T0), mk(reading('A', 'r1', 200), T0 + 10 * MIN)];
    a.push(mk({ kind: 'publish', upTo: { A: 3 } }, T0 + 11 * MIN));
    a.push(mk({ kind: 'edit', target: 'a3', dam: 250 }, T0 + 12 * MIN));
    expect(total(a, 'A')).toBe(200);
    a.push(mk({ kind: 'publish', upTo: { A: 5 } }, T0 + 13 * MIN));
    expect(total(a, 'A')).toBe(250);
  });

  it('montre toujours les pauses, et sépare les équipes', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'r1', 0), T0), mk(reading('B', 'r9', 0), T0), mk({ kind: 'pause', teamId: 'A' }, T0 + 5 * MIN), mk(reading('B', 'r9', 100), T0 + 6 * MIN)];
    a.push(mk({ kind: 'publish', upTo: { B: 5 } }, T0 + 7 * MIN));
    const race = computeRace(settings, teams, publishedActions(a), T0 + 8 * MIN);
    expect(race.teams.A.paused).toBe(true);
    expect(race.teams.B.totalDam).toBe(100);
    expect(publishTimes(a)).toEqual({ B: T0 + 7 * MIN });
    expect(lastPublish(a)?.seq).toBe(6);
  });

  it('fige le temps du relais en cours', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'r1', 0), T0)];
    const race = computeRace(settings, teams, a, T0 + 40 * MIN, { A: T0 + 15 * MIN });
    expect(race.teams.A.stints[0].runMs).toBe(15 * MIN);
  });

  it('deux arbitres qui se relaient ne déclenchent pas « deux appareils »', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'r1', 0), T0, 'd1', 'ref1'), mk(reading('A', 'r1', 5), T0 + 5000, 'd2', 'ref2')];
    expect(computeRace(settings, teams, a, T0 + MIN).teams.A.anomalies).toEqual([]);
    const mk2 = maker();
    const b = [mk2({ kind: 'start' }, T0), mk2(reading('A', 'r1', 0), T0, 'd1'), mk2(reading('A', 'r1', 5), T0 + 5000, 'd2')];
    expect(computeRace(settings, teams, b, T0 + MIN).teams.A.anomalies.map((x) => x.kind)).toEqual(['twoDevices']);
  });
});
