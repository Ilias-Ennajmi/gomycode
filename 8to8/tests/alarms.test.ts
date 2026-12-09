import { describe, expect, it } from 'vitest';
import { alarmItems, QUIET_GRACE_MS } from '@/core/alarms';
import { computeRace } from '@/core/race';
import type { RoundRow } from '@/core/rounds';
import { MIN, T0, maker, reading, runner, settings, team } from './helpers';

const teams = [team('A', 0), team('B', 1)];
const runners = [runner('a1', 'A'), runner('b1', 'B')];
const quietAfter = settings.roundMin * MIN + QUIET_GRACE_MS;

function race(now: number, extra: (a: ReturnType<typeof maker>) => ReturnType<ReturnType<typeof maker>>[] = () => []) {
  const a = maker();
  return computeRace(settings, teams, [a(reading('A', 'a1', 0), T0), a(reading('B', 'b1', 0), T0), a({ kind: 'start' }, T0), ...extra(a)], now);
}

describe('alarmItems', () => {
  it("se tait avant le départ", () => {
    expect(alarmItems(settings, computeRace(settings, teams, [], T0), teams, runners, [], [], T0)).toEqual([]);
  });

  it('signale un tapis sans relevé depuis plus d’un tour et la marge, pas avant', () => {
    expect(alarmItems(settings, race(T0 + quietAfter), teams, runners, [], [], T0 + quietAfter)).toEqual([]);
    const now = T0 + quietAfter + MIN;
    const r = race(now, (a) => [a(reading('B', 'b1', 400), T0 + 20 * MIN)]);
    const items = alarmItems(settings, r, teams, runners, [], [], now);
    expect(items.map((i) => [i.kind, i.teamId])).toEqual([['quiet', 'A']]);
    expect(items[0].text).toContain('21 min');
  });

  it("ne signale pas un tapis en pause", () => {
    const now = T0 + quietAfter + MIN;
    const r = race(now, (a) => [a({ kind: 'pause', teamId: 'A' }, T0 + MIN), a(reading('B', 'b1', 400), T0 + 20 * MIN)]);
    expect(alarmItems(settings, r, teams, runners, [], [], now)).toEqual([]);
  });

  it("signale un chiffre douteux en attente et les alertes d'équilibre, avec des clés stables", () => {
    const now = T0 + 10 * MIN;
    const row = { teamId: 'A', anomalies: ['jump'], lastPending: { id: 'x9' } } as unknown as RoundRow;
    const items = alarmItems(settings, race(now), teams, runners, [row], [{ teamId: 'B', runnerId: 'b1', kind: 'notRun', missingMs: 60 * MIN }], now);
    expect(items.map((i) => i.key)).toEqual(['doubt:x9', 'notRun:b1']);
    expect(items[1].text).toBe("Équipe B : b1 Test n'a pas encore couru");
  });

  it('rappelle, avant la fin, le temps qui manque à un coureur', () => {
    const now = T0 + 10 * MIN;
    const items = alarmItems(settings, race(now), teams, runners, [], [{ teamId: 'B', runnerId: 'b1', kind: 'endShort', missingMs: 25 * MIN }], now);
    expect(items).toEqual([{ key: 'endShort:b1', kind: 'endShort', teamId: 'B', text: 'Équipe B : b1 Test doit encore courir 25 min pour atteindre son minimum' }]);
  });
});
