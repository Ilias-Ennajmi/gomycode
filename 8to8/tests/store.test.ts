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
    expect(DEFAULT_SETTINGS.balance).toEqual({ minRunMin: 60, warnBeforeMin: 120, notRunAfterMin: 240, minStintMin: 5 });
  });

  const ref = (id: string, codeHash: string) => ({ id, name: id, teamId: 'A', codeHash, active: true, sort: 0, gen: 1 });

  it('reconnaît le code d’un arbitre actif, pas celui d’un arbitre désactivé', async () => {
    await store.saveReferee(ref('k1', 'h1'));
    await store.saveReferee({ ...ref('k2', 'h2'), active: false });
    expect(await store.checkRefereeCode('h1', 'ip')).toEqual({ result: 'ok', refereeId: 'k1' });
    expect(await store.checkRefereeCode('h2', 'ip')).toEqual({ result: 'bad' });
    expect((await store.load()).referees.map((r) => r.id)).toEqual(['k1', 'k2']);
  });

  it('bloque après quarante codes faux, sans toucher au compteur du back-office', async () => {
    await store.saveReferee(ref('k1', 'h1'));
    for (let i = 0; i < 40; i++) expect((await store.checkRefereeCode('faux', 'ip')).result).toBe('bad');
    expect((await store.checkRefereeCode('h1', 'ip')).result).toBe('rate');
    expect(await store.checkSecret('admin', 'admin', 'ip')).toBe('ok');
  });

  it('désactive un arbitre déjà cité au journal, supprime les autres', async () => {
    await store.saveReferee(ref('k1', 'h1'));
    await store.saveReferee(ref('k2', 'h2'));
    await store.append([{ ...read('x1'), refereeId: 'k1' }], 'referee');
    await store.remove('referee', 'k1');
    await store.remove('referee', 'k2');
    const rs = (await store.load()).referees;
    expect(rs).toHaveLength(1);
    expect(rs[0]).toMatchObject({ id: 'k1', active: false });
    expect((await store.load()).actions[0].refereeId).toBe('k1');
  });

  it('garde une photo justificative une seule fois, et vider la course l’efface', async () => {
    await store.putProof({ actionId: 'x1', refereeId: 'k1', takenAt: T0, dataUrl: PIXEL });
    const v = await store.version();
    await store.putProof({ actionId: 'x1', refereeId: 'k1', takenAt: T0 + 5, dataUrl: PIXEL });
    expect(await store.version()).toBe(v);
    expect((await store.load()).proofs).toMatchObject([{ actionId: 'x1', refereeId: 'k1', takenAt: T0 }]);
    expect((await store.getProof('x1'))?.type).toBe('image/png');
    await store.addNudge({ id: 'n1', teamId: 'A', at: T0, text: '' });
    expect((await store.load()).nudges).toHaveLength(1);
    await store.wipeRace();
    const d = await store.load();
    expect(d.proofs).toEqual([]);
    expect(d.nudges).toEqual([]);
    expect(await store.getProof('x1')).toBeNull();
  });
});
