import { describe, expect, it } from 'vitest';
import { backupKeyOk, buildBackup } from '@/core/backup';
import type { Action, RaceData } from '@/core/types';
import { maker, MIN, reading, runner, settings, T0, team } from './helpers';

const teams = [team('A', 0), team('B', 1)];
const runners = [runner('a1', 'A', 0), runner('a2', 'A', 1), runner('b1', 'B', 0)];
const data = (actions: Action[]): RaceData => ({
  version: 1, settings, teams, runners, media: [], nudges: [], actions,
  referees: [{ id: 'ref1', name: 'Nadia', teamId: 'A', codeHash: '', active: true, sort: 0, gen: 0 }],
  proofs: [],
});
const ORIGIN = 'https://8to8.example';
const A = (b: ReturnType<typeof buildBackup>) => b.teams.find((t) => t.id === 'A')!;

describe('buildBackup', () => {
  it('désamorce un nom qui commence comme une formule', () => {
    const d = data([]);
    d.teams = [{ ...team('A', 0), name: '=IMPORTXML("http://x")' }, team('B', 1)];
    const b = buildBackup(d, T0 - 10 * MIN, ORIGIN);
    expect(A(b).name).toBe('\'=IMPORTXML("http://x")');
    expect(A(b).color).toBe(team('A', 0).color);
  });

  it('49 lignes de tours par équipe, vides avant le départ', () => {
    const b = buildBackup(data([]), T0 - 10 * MIN, ORIGIN);
    expect(b.status).toBe('before');
    expect(b.teams.map((t) => t.id)).toEqual(['A', 'B']);
    const rounds = A(b).rounds;
    expect(rounds).toHaveLength(49);
    expect(rounds[0].due).toBe('Départ');
    expect(rounds[48].hour).toBe(12);
    expect(rounds.every((r) => r.display === null && r.status === '')).toBe(true);
    expect(A(b).referees).toBe('Nadia');
  });

  it('remplit les tours et garde un tour vide sans fausser la suite', () => {
    const mk = maker();
    const d = data([
      mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0),
      mk(reading('A', 'a1', 250), T0 + 15 * MIN), mk(reading('A', 'a1', 700), T0 + 45 * MIN),
    ]);
    const r = A(buildBackup(d, T0 + 50 * MIN, ORIGIN)).rounds;
    expect(r[0].display).toBe(0);
    expect(r[1].display).toBe(2.5);
    expect(r[2].display).toBeNull();
    expect(r[3].display).toBe(7);
    expect(r[3].adjust).toBe(0);
    expect(r[1].due).toBe('07:15'); // la course est à GMT : T0 = 07:00 dans les aides de test
    expect(r[1].hour).toBe(1);
  });

  it("une remise à zéro passe dans l'ajustement", () => {
    const mk = maker();
    const d = data([
      mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), mk(reading('A', 'a1', 1000), T0 + 15 * MIN),
      mk(reading('A', 'a1', 150, { reset: true, damBeforeReset: 1200 }), T0 + 30 * MIN),
    ]);
    const r = A(buildBackup(d, T0 + 31 * MIN, ORIGIN)).rounds;
    expect(r[2].display).toBe(1.5);
    // Comme l'application : seule la distance avant la remise à zéro (12 − 10 km) est créditée.
    expect(Math.round((r[2].display! - r[1].display! + r[2].adjust) * 100) / 100).toBe(2);
  });

  it('le premier tour rempli porte ce qui a été crédité avant lui', () => {
    const mk = maker();
    const d = data([mk({ kind: 'start' }, T0), mk({ kind: 'adjust', teamId: 'A', dam: 50, reason: 'x' }, T0 + MIN), mk(reading('A', 'a1', 0), T0 + 15 * MIN)]);
    const t = A(buildBackup(d, T0 + 16 * MIN, ORIGIN));
    expect(t.rounds[0].display).toBeNull();
    expect(t.rounds[1].display).toBe(0);
    expect(t.rounds[1].adjust).toBe(0.5);
    expect(t.totalKm).toBe(0.5);
  });

  it('un relevé annulé ne remplit pas le tour', () => {
    const mk = maker();
    const first = mk(reading('A', 'a1', 250), T0 + 15 * MIN);
    const d = data([mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), first, mk({ kind: 'void', target: first.id }, T0 + 16 * MIN)]);
    const r = A(buildBackup(d, T0 + 20 * MIN, ORIGIN)).rounds[1];
    expect(r.display).toBeNull();
    expect(r.status).toBe('annulé'); // la trace de l'annulation reste visible
    expect(r.time).toBe('07:15:00');
  });

  it('statuts publié, en attente, douteux, auteur et photo', () => {
    const mk = maker();
    const start = mk({ kind: 'start' }, T0);
    const base = mk(reading('A', 'a1', 0), T0, 't1', 'ref1');
    const r1 = mk(reading('A', 'a1', 250), T0 + 15 * MIN, 't1', 'ref1');
    const pub = mk({ kind: 'publish', upTo: { A: r1.seq } }, T0 + 16 * MIN);
    const r2 = mk(reading('A', 'a1', 500), T0 + 30 * MIN, 't1', 'ref1');
    const r3 = mk(reading('A', 'a1', 4000), T0 + 45 * MIN, 't1', 'ref1'); // 35 km en 15 min : écart douteux
    const d = { ...data([start, base, r1, pub, r2, r3]), proofs: [{ actionId: r1.id, refereeId: 'ref1', takenAt: r1.at, receivedAt: r1.at }] };
    const r = A(buildBackup(d, T0 + 46 * MIN, ORIGIN)).rounds;
    expect(r[1].status).toBe('publié');
    expect(r[1].by).toBe('Nadia');
    expect(r[1].photo).toBe(`${ORIGIN}/preuve/${r1.id}`);
    expect(r[2].status).toBe('en attente');
    expect(r[2].photo).toBe('');
    expect(r[3].status).toBe('douteux');
  });

  it('relais, coureur en cours et km depuis le dernier tour', () => {
    const mk = maker();
    const d = data([
      mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), mk(reading('A', 'a1', 250), T0 + 15 * MIN),
      mk(reading('A', 'a2', 330), T0 + 20 * MIN),
    ]);
    const t = A(buildBackup(d, T0 + 25 * MIN, ORIGIN));
    expect(t.stints).toHaveLength(2);
    expect(t.stints[0]).toMatchObject({ runner: 'a1 Test', startDisplay: 0, endDisplay: 3.3, adjust: 0, km: 3.3, current: false });
    expect(t.stints[1]).toMatchObject({ runner: 'a2 Test', startDisplay: 3.3, endDisplay: 3.3, current: true });
    expect(t.currentRunner).toBe('a2 Test');
    expect(t.sinceLastRoundKm).toBe(0.8);
    expect(t.totalKm).toBe(3.3);
    expect(t.runners.map((x) => x.name)).toEqual(['a1 Test', 'a2 Test']);
    expect(t.runners[0].minMinutes).toBeGreaterThan(0);
  });

  it("n'expose pas les numéros de téléphone", () => {
    const b = buildBackup(data([]), T0, ORIGIN);
    expect(JSON.stringify(b)).not.toContain('0600000000');
  });
});

describe('backupKeyOk', () => {
  const key = 'x'.repeat(24);
  it('refuse une clé absente ou fausse', () => {
    expect(backupKeyOk(null, key)).toBe('bad');
    expect(backupKeyOk('y'.repeat(24), key)).toBe('bad');
    expect(backupKeyOk('', key)).toBe('bad');
  });
  it("considère une clé d'environnement absente ou trop courte comme non configurée", () => {
    expect(backupKeyOk('k', undefined)).toBe('unset');
    expect(backupKeyOk('short', 'short')).toBe('unset');
  });
  it('accepte la bonne clé', () => {
    expect(backupKeyOk(key, key)).toBe('ok');
  });
});
