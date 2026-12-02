import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '@/core/store-memory';
import { DEFAULT_SETTINGS } from '@/core/store';
import type { NewAction } from '@/core/types';
import { T0, runner, team } from './helpers';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const read = (id: string, runnerId = 'r1'): NewAction => ({ id, at: T0, device: 't1', kind: 'reading', teamId: 'A', runnerId, dam: 100 });

let store: MemoryStore;
beforeEach(async () => {
  store = new MemoryStore(null);
  await store.saveTeam(team('A'));
  await store.saveRunner(runner('r1', 'A'));
  await store.saveRunner(runner('r2', 'A'));
});

describe('magasin', () => {
  it('une action envoyée deux fois est comptée une fois', async () => {
    const first = await store.append([read('x1')], 'referee');
    const v = await store.version();
    const second = await store.append([read('x1')], 'referee');
    expect(first.stored).toEqual(['x1']);
    expect(second.stored).toEqual([]);
    expect((await store.load()).actions).toHaveLength(1);
    expect(await store.version()).toBe(v);
  });

  it("garde l'ordre d'arrivée et l'auteur", async () => {
    await store.append([read('x1'), read('x2')], 'referee');
    await store.append([read('x3')], 'admin');
    const { actions } = await store.load();
    expect(actions.map((a) => [a.id, a.seq, a.actor])).toEqual([['x1', 1, 'referee'], ['x2', 2, 'referee'], ['x3', 3, 'admin']]);
    expect(actions[0].receivedAt).toBeGreaterThan(0);
  });

  it('chaque écriture fait avancer la version', async () => {
    const v0 = await store.version();
    await store.saveSettings({ name: 'Essai' });
    const v1 = await store.version();
    await store.append([read('x1')], 'referee');
    expect(v1).toBeGreaterThan(v0);
    expect(await store.version()).toBeGreaterThan(v1);
    expect((await store.load()).settings.name).toBe('Essai');
    expect((await store.load()).settings.endAt).toBe(DEFAULT_SETTINGS.endAt);
  });

  it('un coureur qui a couru est archivé, pas supprimé', async () => {
    await store.append([read('x1', 'r1')], 'referee');
    await store.remove('runner', 'r1');
    await store.remove('runner', 'r2');
    const { runners } = await store.load();
    expect(runners.map((r) => [r.id, r.archived])).toEqual([['r1', true]]);
  });

  it('une équipe qui a des relevés est archivée', async () => {
    await store.append([read('x1')], 'referee');
    await store.remove('team', 'A');
    expect((await store.load()).teams.map((t) => [t.id, t.archived])).toEqual([['A', true]]);
  });

  it('vider la course garde les équipes et les coureurs', async () => {
    await store.append([read('x1')], 'referee');
    await store.wipeRace();
    const d = await store.load();
    expect(d.actions).toEqual([]);
    expect(d.teams).toHaveLength(1);
    expect(d.runners).toHaveLength(2);
  });

  it('huit mauvais codes bloquent les suivants', async () => {
    await store.setSecret('referee', '4821');
    expect(await store.checkSecret('referee', '4821', 'ip1')).toBe('ok');
    for (let i = 0; i < 8; i++) expect(await store.checkSecret('referee', '0000', 'ip2')).toBe('bad');
    expect(await store.checkSecret('referee', '4821', 'ip2')).toBe('rate');
    expect(await store.checkSecret('referee', '4821', 'ip1')).toBe('ok');
    expect(await store.checkSecret('admin', '4821', 'ip1')).toBe('bad');
  });

  it('images : PNG accepté, SVG et gros fichiers refusés', async () => {
    const id = await store.putImage(PIXEL);
    const img = await store.getImage(id);
    expect(img?.type).toBe('image/png');
    expect(img?.bytes.length).toBeGreaterThan(20);
    await expect(store.putImage('data:image/svg+xml;base64,PHN2Zy8+')).rejects.toThrow();
    await expect(store.putImage(`data:image/png;base64,${'A'.repeat(600_000)}`)).rejects.toThrow();
    expect(await store.getImage('inconnu')).toBeNull();
  });
});

describe('réglages par défaut', () => {
  it('19 décembre 2026, de 8 h à 20 h à Casablanca', () => {
    const fmt = (ms: number) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' }).format(ms);
    expect(fmt(DEFAULT_SETTINGS.startAt)).toBe('19/12/2026 08:00');
    expect(fmt(DEFAULT_SETTINGS.endAt)).toBe('19/12/2026 20:00');
    expect(DEFAULT_SETTINGS).toMatchObject({ minTeamSize: 6, maxTeamSize: 8, maxSpeedKmh: 25, maxJumpDam: 1500, milestoneDam: 2500 });
    expect(DEFAULT_SETTINGS.balance).toEqual({ maxSharePct: 30, notRunAfterMin: 240, minDam: 0 });
  });
});
