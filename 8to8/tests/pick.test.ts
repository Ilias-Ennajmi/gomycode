import { describe, expect, it } from 'vitest';
import { computeRace } from '@/core/race';
import { MIN_REST_MS, minRunMs, pickHints } from '@/core/stats';
import { MIN, T0, maker, reading, runner, settings, team } from './helpers';

const teams = [team('A', 0)];
const runners = [runner('a1', 'A', 0), runner('a2', 'A', 1), runner('a3', 'A', 2), runner('a4', 'A', 3)];

describe('pickHints', () => {
  it('rien avant le départ', () => {
    expect(pickHints(settings, computeRace(settings, teams, [], T0), runners, 'A', T0)).toBeNull();
  });

  it('donne le temps couru, l’état de chacun, et propose celui qui a le moins couru en laissant souffler', () => {
    const a = maker();
    const acts = [
      a(reading('A', 'a1', 0), T0), a({ kind: 'start' }, T0),
      a(reading('A', 'a2', 500), T0 + 30 * MIN), // a1 a couru 30 min, a2 monte
      a(reading('A', 'a3', 900), T0 + 50 * MIN), // a2 a couru 20 min, a3 monte
    ];
    const now = T0 + 55 * MIN;
    const h = pickHints(settings, computeRace(settings, teams, acts, now), runners, 'A', now)!;
    expect(h.get('a1')).toMatchObject({ runMs: 30 * MIN, state: 'short', restMs: 25 * MIN, suggested: false });
    expect(h.get('a2')).toMatchObject({ runMs: 20 * MIN, state: 'short', restMs: 5 * MIN, suggested: false });
    expect(h.get('a3')).toMatchObject({ runMs: 5 * MIN, restMs: null, suggested: false }); // sur le tapis
    // a4 n'a jamais couru : c'est lui qu'on propose.
    expect(h.get('a4')).toMatchObject({ runMs: 0, state: 'notRun', suggested: true, minMs: minRunMs(settings, 4) });
  });

  it("quand tout le monde a couru, propose le moins chargé parmi ceux qui ont récupéré", () => {
    const a = maker();
    const two = [runner('a1', 'A', 0), runner('a2', 'A', 1), runner('a3', 'A', 2)];
    const acts = [
      a(reading('A', 'a1', 0), T0), a({ kind: 'start' }, T0),
      a(reading('A', 'a2', 300), T0 + 10 * MIN),
      a(reading('A', 'a3', 900), T0 + 40 * MIN),
      a(reading('A', 'a1', 1000), T0 + 45 * MIN), // a3 n'a couru que 5 min, mais vient de descendre
    ];
    const now = T0 + 45 * MIN + MIN_REST_MS / 2;
    const h = pickHints(settings, computeRace(settings, teams, acts, now), two, 'A', now)!;
    expect(h.get('a3')!.restMs).toBeLessThan(MIN_REST_MS);
    expect([...h].filter(([, x]) => x.suggested).map(([id]) => id)).toEqual(['a2']);
  });
});
