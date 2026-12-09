import { describe, expect, it } from 'vitest';
import { publishedActions } from '@/core/publish';
import { computeRace } from '@/core/race';
import { autoPublish, currentRound, roundAt, roundRows } from '@/core/rounds';
import { alertDelays, balanceFlags, balanceRows, minRunMs, publishMoments } from '@/core/stats';
import type { Action, RaceData } from '@/core/types';
import { HOUR, maker, MIN, reading, runner, settings, T0, team } from './helpers';

const teams = [team('A', 0), team('B', 1), team('C', 2)];
const data = (actions: Action[], s = settings): RaceData => ({ version: 1, settings: s, teams, runners: [], media: [], referees: [], nudges: [], proofs: [], actions });
const races = (d: RaceData, now: number) => ({
  full: computeRace(d.settings, d.teams, d.actions, now),
  pub: computeRace(d.settings, d.teams, publishedActions(d.actions), now),
});

describe('tours', () => {
  it('numérote les tours depuis le départ', () => {
    expect(currentRound(settings, T0 - 1)).toBeNull();
    expect(currentRound(settings, T0)).toBe(0);
    expect(currentRound(settings, T0 + 29 * MIN)).toBe(1);
    expect(currentRound(settings, T0 + 13 * HOUR)).toBe(48);
    expect(roundAt(settings, 2)).toBe(T0 + 30 * MIN);
  });

  it('un relevé compte pour le tour à partir de deux minutes avant', () => {
    const mk = maker();
    const d = data([mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), mk(reading('B', 'b1', 0), T0), mk(reading('A', 'a1', 200), T0 + 13 * MIN), mk(reading('B', 'b1', 200), T0 + 12 * MIN)]);
    const now = T0 + 16 * MIN;
    const { full, pub } = races(d, now);
    const rows = roundRows(d, full, pub, 1, now);
    expect(rows.map((r) => r.filled)).toEqual([true, false, false]);
    expect(rows[0]).toMatchObject({ pendingCount: 2, deltaDam: 200, maxSeq: 4, publishedThisRound: false });
    expect(rows[2].idleMs).toBe(16 * MIN);
  });
});

describe('publication automatique', () => {
  const base = () => {
    const mk = maker();
    return { mk, a: [mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), mk(reading('B', 'b1', 0), T0), mk(reading('A', 'a1', 250), T0 + 15 * MIN), mk(reading('B', 'b1', 240), T0 + 15 * MIN)] };
  };
  const auto = (d: RaceData, now: number) => autoPublish(d, computeRace(d.settings, d.teams, d.actions, now), now);

  it('attend le délai, puis publie les tapis sans alerte', () => {
    const { a } = base();
    expect(auto(data(a), T0 + 19 * MIN)).toBeNull();
    const p = auto(data(a), T0 + 20 * MIN);
    expect(p).toMatchObject({ kind: 'publish', device: 'auto', upTo: { A: 4, B: 5 }, id: 'auto-0-1-5' });
    expect(auto(data(a), T0 + 21 * MIN)?.id).toBe(p?.id);
  });

  it('retient un tapis dont le chiffre baisse, et celui déjà publié à la main', () => {
    const { mk, a } = base();
    a.push(mk(reading('B', 'b1', 100), T0 + 16 * MIN));
    a.push(mk(reading('C', 'c1', 0), T0 + 16 * MIN));
    a.push(mk({ kind: 'publish', upTo: { C: 7 } }, T0 + 17 * MIN));
    expect(auto(data(a), T0 + 21 * MIN)).toMatchObject({ upTo: { A: 4 } });
    expect(Object.keys(auto(data(a), T0 + 21 * MIN)!.upTo)).toEqual(['A']);
  });

  it('retient une saisie d’arbitre réaffecté, et se tait quand il est réglé sur zéro ou après la fin', () => {
    const { mk, a } = base();
    a.push({ ...mk(reading('A', 'a1', 260), T0 + 16 * MIN), flag: 'reassigned' });
    expect(Object.keys(auto(data(a), T0 + 21 * MIN)!.upTo)).toEqual(['B']);
    expect(auto(data(a, { ...settings, autoPublishMin: 0 }), T0 + 21 * MIN)).toBeNull();
    expect(auto(data(a), T0 + 12 * HOUR)).toBeNull();
  });

  it('l’organisateur absent une heure : chaque tour part tout seul', () => {
    const mk = maker();
    const a: Action[] = [mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0)];
    for (let k = 1; k <= 4; k++) {
      a.push(mk(reading('A', 'a1', k * 200), T0 + k * 15 * MIN));
      const p = auto(data(a), T0 + k * 15 * MIN + 5 * MIN);
      expect(p).not.toBeNull();
      a.push({ ...p!, seq: a.length + 1, receivedAt: p!.at, actor: 'admin' } as Action);
    }
    expect(computeRace(settings, teams, publishedActions(a), T0 + 70 * MIN).teams.A.totalDam).toBe(800);
  });
});

describe('temps forts d’une publication', () => {
  it('annonce le changement net, trois au plus', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), mk(reading('B', 'b1', 0), T0), mk(reading('C', 'c1', 0), T0),
      mk(reading('B', 'b1', 300), T0 + 10 * MIN), mk(reading('C', 'c1', 200), T0 + 10 * MIN), mk(reading('A', 'a1', 100), T0 + 10 * MIN)];
    const before = computeRace(settings, teams, a, T0 + 11 * MIN);
    a.push(mk(reading('A', 'a1', 2600), T0 + 25 * MIN));
    const after = computeRace(settings, teams, a, T0 + 26 * MIN);
    const m = publishMoments(settings, teams, before, after, T0 + 27 * MIN, 9);
    expect(m[0]).toMatchObject({ kind: 'overtake', teamId: 'A', otherTeamId: 'B', at: T0 + 27 * MIN });
    expect(m.filter((x) => x.kind === 'overtake')).toHaveLength(1);
    expect(m.some((x) => x.kind === 'teamMilestone' && x.teamId === 'A' && x.dam === 2500)).toBe(true);
    expect(m.length).toBeLessThanOrEqual(3);
  });
});

describe('minimum par coureur', () => {
  it('vaut le temps fixé, plafonné à la part égale pour une équipe trop nombreuse', () => {
    expect(minRunMs(settings, 6)).toBe(60 * MIN);
    expect(minRunMs(settings, 8)).toBe(60 * MIN);
    expect(minRunMs(settings, 12)).toBe(60 * MIN);
    expect(minRunMs(settings, 16)).toBe(45 * MIN);
    expect(minRunMs(settings, 0)).toBe(0);
    expect(minRunMs({ ...settings, balance: { ...settings.balance, minRunMin: 0 } }, 6)).toBe(0);
  });

  it('signale une équipe qui ne peut plus tenir le minimum', () => {
    const rs = [0, 1, 2, 3, 4, 5].map((i) => runner(`a${i}`, 'A', i));
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'a0', 0), T0)];
    const early = computeRace(settings, [teams[0]], a, T0 + HOUR);
    expect(balanceRows(settings, early, rs, T0 + HOUR)[0]).toMatchObject({ minMs: 60 * MIN, feasible: true });
    const late = computeRace(settings, [teams[0]], a, T0 + 11.5 * HOUR);
    const row = balanceRows(settings, late, rs, T0 + 11.5 * HOUR)[0];
    expect(row.feasible).toBe(false);
    expect(row.runners[0].missingMs).toBe(0);
    const flags = balanceFlags(settings, late, rs, T0 + 11.5 * HOUR);
    expect(flags.filter((f) => f.kind === 'underMin').map((f) => f.runnerId)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  });
});

describe('rappel avant la fin', () => {
  // a0 court seul jusqu'à 17 h 30, puis a1 prend le tapis : 30 min pour a1 à 18 h, rien pour les autres.
  const rs = [0, 1, 2].map((i) => runner(`a${i}`, 'A', i));
  const mk = maker();
  const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'a0', 0), T0), mk(reading('A', 'a1', 9000), T0 + 9.5 * HOUR)];
  const at = (h: number) => balanceFlags(settings, computeRace(settings, [teams[0]], a, T0 + h * HOUR), rs, T0 + h * HOUR);

  it('ne dit rien avant l’heure du rappel', () => {
    expect(at(9.9).filter((f) => f.kind === 'endShort')).toEqual([]);
  });

  it('signale, à l’heure du rappel, chaque coureur encore sous son minimum', () => {
    const flags = at(10);
    expect(flags.filter((f) => f.kind === 'endShort').map((f) => f.runnerId)).toEqual(['a1', 'a2']);
    expect(flags.some((f) => f.runnerId === 'a0')).toBe(false);
  });

  it('laisse la place à « ne peut plus l’atteindre » quand il est trop tard', () => {
    const flags = at(11.5);
    const kinds = flags.filter((f) => f.runnerId === 'a2').map((f) => f.kind);
    expect(kinds).toContain('underMin');
    expect(kinds).not.toContain('endShort');
  });

  it('se coupe avec un rappel à 0', () => {
    const off = { ...settings, balance: { ...settings.balance, warnBeforeMin: 0 } };
    const flags = balanceFlags(off, computeRace(off, [teams[0]], a, T0 + 10 * HOUR), rs, T0 + 10 * HOUR);
    expect(flags.filter((f) => f.kind === 'endShort')).toEqual([]);
  });
});

describe('correction en attente sur un relevé déjà publié', () => {
  it('une correction qui rend le chiffre douteux retient le tapis et se voit au tour de contrôle', () => {
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), mk(reading('A', 'a1', 250), T0 + 15 * MIN)];
    a.push(mk({ kind: 'publish', upTo: { A: 3 } }, T0 + 16 * MIN));
    a.push(mk({ kind: 'edit', target: a[2].id, dam: 2500 }, T0 + 31 * MIN));
    const d = data(a);
    const now = T0 + 36 * MIN;
    const { full, pub } = races(d, now);
    expect(roundRows(d, full, pub, 2, now)[0].anomalies.length).toBeGreaterThan(0);
    expect(autoPublish(d, full, now)).toBeNull();
  });
});

describe('délais des alertes sur une course courte', () => {
  it('ne change rien sur 12 heures', () => {
    expect(alertDelays(settings)).toEqual({ warnBeforeMs: 2 * HOUR, notRunAfterMs: 4 * HOUR });
  });

  it('se ramène à la durée d’un test d’une heure', () => {
    const short = { ...settings, endAt: settings.startAt + HOUR };
    expect(alertDelays(short)).toEqual({ warnBeforeMs: 10 * MIN, notRunAfterMs: 20 * MIN });
  });

  it('ne sonne pas le rappel dès le départ d’un test court', () => {
    const short = { ...settings, endAt: settings.startAt + HOUR };
    const rs = [0, 1].map((i) => runner(`a${i}`, 'A', i));
    const mk = maker();
    const a = [mk({ kind: 'start' }, T0), mk(reading('A', 'a0', 0), T0)];
    const flags = balanceFlags(short, computeRace(short, [teams[0]], a, T0 + 5 * MIN), rs, T0 + 5 * MIN);
    expect(flags).toEqual([]);
  });
});
