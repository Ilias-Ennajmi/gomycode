import { describe, expect, it } from 'vitest';
import { alarmItems } from '@/core/alarms';
import { withDefaults } from '@/core/defaults';
import { computeRace } from '@/core/race';
import { minStintMs, shortStints } from '@/core/stats';
import { MIN, T0, maker, runner, settings, team } from './helpers';

const teams = [team('A')];
const runners = [runner('r1', 'A', 0), runner('r2', 'A', 1), runner('r3', 'A', 2)];

function raceWith(switchAfterMin: number[], now: number) {
  const a = maker();
  const actions = [a({ kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 0 }, T0 - MIN), a({ kind: 'start' }, T0)];
  let at = T0;
  let dam = 0;
  const order = ['r2', 'r3', 'r1'];
  switchAfterMin.forEach((m, i) => {
    at += m * MIN;
    dam += Math.round(m * 2);
    actions.push(a({ kind: 'reading', teamId: 'A', runnerId: order[i % 3], dam }, at));
  });
  return computeRace(settings, teams, actions, now);
}

describe('minimum par passage sur le tapis (règle retirée)', () => {
  it('est désactivé, même si un ancien réglage valait 5 min', () => {
    expect(withDefaults({}).balance.minStintMin).toBe(0);
    expect(withDefaults({ balance: { ...settings.balance, minStintMin: 5 } }).balance.minStintMin).toBe(0);
    expect(minStintMs({ ...settings, balance: { ...settings.balance, minStintMin: 5 } })).toBe(0);
  });

  it('ne signale aucun relais court', () => {
    const race = raceWith([12, 3, 5], T0 + 21 * MIN);
    expect(shortStints(settings, race)).toHaveLength(0);
  });

  it('compte la distance du relais court', () => {
    const race = raceWith([12, 3], T0 + 16 * MIN);
    expect(race.teams.A.totalDam).toBe(30);
    expect(race.teams.A.stints.find((s) => s.runnerId === 'r2')?.dam).toBe(6);
  });

  it('n’apparaît pas dans les alertes de l’organisateur', () => {
    const now = T0 + 16 * MIN;
    const race = raceWith([12, 3], now);
    const items = alarmItems({ ...settings, balance: { ...settings.balance, minStintMin: 5 } }, race, teams, runners, [], [], now);
    expect(items.filter((i) => i.kind === 'shortStint')).toHaveLength(0);
  });
});

describe('formatMinSec', () => {
  it('écrit une durée courte en mots', async () => {
    const { formatMinSec } = await import('@/core/km');
    expect(formatMinSec(4_000)).toBe('4 s');
    expect(formatMinSec(192_000)).toBe('3 min 12 s');
    expect(formatMinSec(300_000)).toBe('5 min');
    expect(formatMinSec(3_900_000)).toBe('1 h 05');
  });
});
