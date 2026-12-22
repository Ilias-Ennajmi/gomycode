import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { buildBackup, type Backup, type BackupTeam } from '@/core/backup';
import type { Action, RaceData } from '@/core/types';
import { maker, MIN, reading, runner, settings, T0, team } from './helpers';

type Gs = {
  teamTabName: (t: Pick<BackupTeam, 'treadmill' | 'name'>) => string;
  roundValues: (t: BackupTeam) => unknown[][];
  stintValues: (t: BackupTeam) => unknown[][];
  runnerValues: (t: BackupTeam) => unknown[][];
  addedKmFormula: (row: number) => string;
  isUsable: (json: unknown) => boolean;
  totalFormula: (lastRow: number) => string;
  lastFilledRow: (t: BackupTeam) => number;
  teamSignature: (t: BackupTeam, json: Backup) => string;
  totalsMessage: (rows: { name: string; sheet: number; app: number }[]) => string;
  failureAlert: (count: number) => boolean;
};

const ctx = vm.createContext({});
vm.runInContext(readFileSync(join(__dirname, '../scripts/backup-sheet.gs'), 'utf8'), ctx);
const gs = ctx as unknown as Gs;

const data = (actions: Action[]): RaceData => ({
  version: 1, settings, teams: [team('A', 0), team('B', 1)], runners: [runner('a1', 'A', 0), runner('a2', 'A', 1), runner('b1', 'B', 0)],
  media: [], nudges: [], actions, proofs: [], referees: [],
});

function fixture(): Backup {
  const mk = maker();
  const first = mk(reading('A', 'a1', 900), T0 + 30 * MIN);
  return buildBackup(data([
    mk({ kind: 'start' }, T0), mk(reading('A', 'a1', 0), T0), mk(reading('A', 'a1', 250), T0 + 15 * MIN),
    first, mk({ kind: 'void', target: first.id }, T0 + 31 * MIN),
    mk(reading('A', 'a2', 1000), T0 + 45 * MIN),
    mk(reading('A', 'a2', 120, { reset: true, damBeforeReset: 1150 }), T0 + 60 * MIN),
    mk({ kind: 'adjust', teamId: 'A', dam: 40, reason: 'oubli' }, T0 + 62 * MIN),
    mk(reading('A', 'a1', 300), T0 + 66 * MIN),
  ]), T0 + 70 * MIN, 'https://x.test');
}

/** Ce que la colonne « km ajoutés » de la feuille calcule, ligne par ligne. */
function sheetTotal(t: BackupTeam): number {
  let prev: number | null = null;
  let sum = 0;
  for (const r of gs.roundValues(t)) {
    const display = r[2] as number | '';
    if (display === '') continue;
    sum += display - (prev ?? display) + (r[3] as number);
    prev = display;
  }
  return Math.round((sum + t.sinceLastRoundKm) * 100) / 100;
}

describe('backup-sheet.gs', () => {
  it('49 lignes de 9 colonnes pour les tours', () => {
    const rows = gs.roundValues(fixture().teams[0]);
    expect(rows).toHaveLength(49);
    expect(rows.every((r) => r.length === 9)).toBe(true);
    expect(rows[0][0]).toBe('Départ');
  });

  it('les colonnes de la feuille retombent sur le total de l’application (remise à zéro, annulation, ajustement)', () => {
    const b = fixture();
    for (const t of b.teams) expect(sheetTotal(t)).toBe(t.totalKm);
    expect(b.teams[0].totalKm).toBeGreaterThan(0);
  });

  it('relais et coureurs', () => {
    const t = fixture().teams[0];
    expect(gs.stintValues(t).every((r) => r.length === 7)).toBe(true);
    expect(gs.runnerValues(t)).toEqual([['a1 Test', 'a1', expect.any(Number)], ['a2 Test', 'a2', expect.any(Number)]]);
  });

  it('formule des km ajoutés', () => {
    expect(gs.addedKmFormula(7)).toBe('=IF(C7="","",C7-IFERROR(LOOKUP(2,1/(C$6:C6<>""),C$6:C6),C7)+D7)');
    expect(gs.addedKmFormula(6)).toBe('=IF(C6="","",D6)');
  });

  it('refuse une réponse vide ou cassée', () => {
    expect(gs.isUsable(null)).toBe(false);
    expect(gs.isUsable({ teams: [] })).toBe(false);
    expect(gs.isUsable({ error: 'Clé invalide' })).toBe(false);
    expect(gs.isUsable({ teams: [{ id: 'A' }] })).toBe(false);
    expect(gs.isUsable(JSON.parse(JSON.stringify(fixture())))).toBe(true);
  });

  it("nom d'onglet de 30 caractères au plus", () => {
    expect(gs.teamTabName({ treadmill: 3, name: 'Atlas' })).toBe('Tapis 3 · Atlas');
    expect(gs.teamTabName({ treadmill: 3, name: 'Une équipe au nom vraiment beaucoup trop long' }).length).toBeLessThanOrEqual(30);
    expect(gs.teamTabName({ treadmill: 1, name: "L'équipe [A]" })).not.toMatch(/[[\]'*?:/\\]/);
  });

  it('total : les km « depuis le dernier tour » ne comptent plus dès qu’un tour est saisi à la main', () => {
    expect(gs.totalFormula(54)).toBe('=ROUND(SUM(E6:E54)+IF(COUNT(INDIRECT("C"&(AE8+1)&":C54"))>0,0,AE5),2)');
    const t = fixture().teams[0];
    const last = gs.lastFilledRow(t);
    expect(gs.roundValues(t)[last - 6][2]).not.toBe('');
    expect(gs.roundValues(t).slice(last - 6 + 1).every((r) => r[2] === '')).toBe(true);
    expect(gs.lastFilledRow(fixture().teams[1])).toBe(5);
  });

  it("la signature d'une équipe ignore l'heure de la lecture", () => {
    const a = fixture();
    const b = { ...a, generatedAt: a.generatedAt + 60_000, clock: '09:11:00' };
    expect(gs.teamSignature(a.teams[0], a)).toBe(gs.teamSignature(b.teams[0], b));
    expect(gs.teamSignature(a.teams[0], a)).not.toBe(gs.teamSignature(a.teams[0], { ...a, status: 'finished' }));
  });

  it('signale un écart entre la feuille et l’application', () => {
    expect(gs.totalsMessage([{ name: 'A', sheet: 3.3, app: 3.3 }, { name: 'B', sheet: 1.004, app: 1 }])).toBe('');
    expect(gs.totalsMessage([{ name: 'A', sheet: 2, app: 3.3 }])).toBe('écart feuille/app : A (feuille 2 km, app 3.3 km)');
  });

  it('un courriel au 3e échec de suite, pas avant ni à chaque minute', () => {
    expect([1, 2, 3, 4, 10].map((n) => gs.failureAlert(n))).toEqual([false, false, true, false, false]);
  });
});
