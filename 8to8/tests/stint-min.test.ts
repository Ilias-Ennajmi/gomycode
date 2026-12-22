import { describe, expect, it } from 'vitest';
import { alarmItems } from '@/core/alarms';
import { withDefaults } from '@/core/defaults';
import { computeRace } from '@/core/race';
import { minStintMs, minStintMsAt, shortStints, stintRuleEndsAt } from '@/core/stats';
import { HOUR, MIN, T0, maker, runner, settings, team } from './helpers';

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

describe('minimum par passage sur le tapis', () => {
  it('vaut 5 min par défaut, et 5 min restent 5 min sur 12 heures', () => {
    expect(withDefaults({}).balance.minStintMin).toBe(5);
    expect(minStintMs(settings)).toBe(5 * MIN);
  });

  it('se ramène à la durée d’un test court, et 0 le désactive', () => {
    expect(minStintMs({ ...settings, endAt: T0 + HOUR })).toBe(HOUR / 48);
    expect(minStintMs({ ...settings, balance: { ...settings.balance, minStintMin: 0 } })).toBe(0);
  });

  it('signale un relais changé avant 5 min, pas les autres ni celui en cours', () => {
    const race = raceWith([12, 3, 5], T0 + 21 * MIN);
    const short = shortStints(settings, race);
    expect(short).toHaveLength(1);
    expect(short[0]).toMatchObject({ teamId: 'A', runnerId: 'r2', runMs: 3 * MIN });
  });

  it('compte quand même la distance du relais court', () => {
    const race = raceWith([12, 3], T0 + 16 * MIN);
    expect(race.teams.A.totalDam).toBe(30);
    expect(race.teams.A.stints.find((s) => s.runnerId === 'r2')?.dam).toBe(6);
  });

  it('apparaît dans les alertes de l’organisateur', () => {
    const now = T0 + 16 * MIN;
    const race = raceWith([12, 3], now);
    const items = alarmItems(settings, race, teams, runners, [], [], now).filter((i) => i.kind === 'shortStint');
    expect(items).toHaveLength(1);
    expect(items[0].text).toContain('r2 Test');
    expect(items[0].text).toContain('minimum 5 min');
  });
});

describe('dernière heure : sprints libres', () => {
  it('la règle vaut jusqu’à une heure de la fin, plus après', () => {
    expect(stintRuleEndsAt(settings)).toBe(settings.endAt - HOUR);
    expect(minStintMsAt(settings, settings.endAt - HOUR - 1)).toBe(5 * MIN);
    expect(minStintMsAt(settings, settings.endAt - HOUR)).toBe(0);
    expect(minStintMsAt(settings, settings.endAt - MIN)).toBe(0);
  });

  it('un relais court terminé dans la dernière heure n’est pas signalé', () => {
    // 11 h 02 de course, puis un relais de 2 min terminé à 11 h 04 : dans la dernière heure.
    const now = T0 + 11 * HOUR + 10 * MIN;
    const race = raceWith([11 * 60 + 2, 2], now);
    expect(shortStints(settings, race)).toHaveLength(0);
    expect(alarmItems(settings, race, teams, runners, [], [], now).filter((i) => i.kind === 'shortStint')).toHaveLength(0);
  });

  it('un relais court terminé juste avant la dernière heure reste signalé', () => {
    const race = raceWith([10 * 60 + 50, 3], T0 + 11 * HOUR + 10 * MIN);
    expect(shortStints(settings, race)).toHaveLength(1);
  });

  it('sur un test court, la fenêtre libre est le dernier douzième', () => {
    expect(stintRuleEndsAt({ ...settings, endAt: T0 + HOUR })).toBe(T0 + HOUR - 5 * MIN);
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
