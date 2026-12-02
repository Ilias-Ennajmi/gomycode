import { beforeEach, describe, expect, it } from 'vitest';
import { postActions, publicState } from '@/core/api';
import { MemoryStore } from '@/core/store-memory';
import { T0, runner, team } from './helpers';

const NOW = T0 + 60_000;
const read = (id: string, over: Record<string, unknown> = {}) => ({ id, at: T0, device: 'tablette-1', kind: 'reading', teamId: 'A', runnerId: 'r1', dam: 100, ...over });

let store: MemoryStore;
beforeEach(async () => {
  store = new MemoryStore(null);
  await store.saveTeam(team('A'));
  await store.saveTeam(team('B', 1));
  await store.saveRunner(runner('r1', 'A'));
  await store.saveRunner(runner('q1', 'B'));
});

const count = async () => (await store.load()).actions.length;

describe('envoi des actions', () => {
  it('sans session : 401', async () => {
    const r = await postActions(store, null, { actions: [read('action-0001')] }, NOW);
    expect(r.status).toBe(401);
    expect(await count()).toBe(0);
  });

  it('un relevé valable est stocké', async () => {
    const r = await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ stored: ['action-0001'] });
    expect((await store.load()).actions[0]).toMatchObject({ kind: 'reading', dam: 100, actor: 'referee', device: 'tablette-1' });
  });

  it('équipe inconnue : 400 et rien de stocké, même les actions valables du lot', async () => {
    const r = await postActions(store, 'referee', { actions: [read('action-0001'), read('action-0002', { teamId: 'Z' })] }, NOW);
    expect(r.status).toBe(400);
    expect(await count()).toBe(0);
  });

  it("coureur d'une autre équipe : 400", async () => {
    expect((await postActions(store, 'referee', { actions: [read('action-0001', { runnerId: 'q1' })] }, NOW)).status).toBe(400);
  });

  it.each([
    ['distance décimale', { dam: 12.5 }],
    ['distance négative', { dam: -1 }],
    ['distance texte', { dam: '100' }],
    ['heure absente', { at: undefined }],
    ['identifiant trop court', { id: 'x' }],
    ['genre inconnu', { kind: 'explode' }],
  ])('%s : 400', async (_n, over) => {
    expect((await postActions(store, 'referee', { actions: [read('action-0001', over)] }, NOW)).status).toBe(400);
    expect(await count()).toBe(0);
  });

  it('corps illisible : 400', async () => {
    for (const body of [null, {}, { actions: 'x' }, { actions: [null] }]) {
      expect((await postActions(store, 'referee', body, NOW)).status).toBe(400);
    }
  });

  it("une heure dans le futur est ramenée à maintenant", async () => {
    await postActions(store, 'referee', { actions: [read('action-0001', { at: NOW + 3_600_000 })] }, NOW);
    expect((await store.load()).actions[0].at).toBe(NOW + 5000);
  });

  it('les champs en trop ne sont pas stockés', async () => {
    await postActions(store, 'referee', { actions: [read('action-0001', { actor: 'admin', seq: 999, evil: '<script>' })] }, NOW);
    const a = (await store.load()).actions[0] as unknown as Record<string, unknown>;
    expect(a.actor).toBe('referee');
    expect(a.seq).toBe(1);
    expect(a.evil).toBeUndefined();
  });

  it('course verrouillée : seul le déverrouillage passe', async () => {
    await postActions(store, 'admin', { actions: [{ id: 'action-lock', at: T0, device: 'd', kind: 'lock' }] }, NOW);
    const refused = await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW);
    expect(refused.status).toBe(403);
    expect(refused.body).toEqual({ error: 'locked' });
    const unlock = await postActions(store, 'referee', { actions: [{ id: 'action-unlk', at: T0 + 1, device: 'd', kind: 'unlock' }] }, NOW);
    expect(unlock.status).toBe(200);
    expect((await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW)).status).toBe(200);
  });

  it("annuler une action du même lot est permis, une cible inconnue non", async () => {
    const ok = await postActions(store, 'referee', { actions: [read('action-0001'), { id: 'action-void', at: T0 + 1, device: 'd', kind: 'void', target: 'action-0001' }] }, NOW);
    expect(ok.status).toBe(200);
    const bad = await postActions(store, 'referee', { actions: [{ id: 'action-vd02', at: T0 + 2, device: 'd', kind: 'void', target: 'action-9999' }] }, NOW);
    expect(bad.status).toBe(400);
  });

  it('un ajustement exige un motif', async () => {
    const adj = (reason: string) => ({ id: `action-adj${reason.length}`, at: T0, device: 'd', kind: 'adjust', teamId: 'A', dam: -200, reason });
    expect((await postActions(store, 'admin', { actions: [adj('')] }, NOW)).status).toBe(400);
    expect((await postActions(store, 'admin', { actions: [adj('pénalité')] }, NOW)).status).toBe(200);
  });
});

describe('verrou évalué au fil du lot', () => {
  const lock = { id: 'action-lock', at: T0, device: 'd', kind: 'lock' };
  const unlock = { id: 'action-unlk', at: T0 + 2, device: 'd', kind: 'unlock' };
  it('déverrouiller puis corriger dans le même lot est accepté', async () => {
    await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW);
    await postActions(store, 'admin', { actions: [lock] }, NOW);
    const r = await postActions(store, 'referee', { actions: [unlock, { id: 'action-edit', at: T0 + 3, device: 'd', kind: 'edit', target: 'action-0001', dam: 120 }] }, NOW);
    expect(r.status).toBe(200);
  });
  it('corriger puis déverrouiller reste refusé', async () => {
    await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW);
    await postActions(store, 'admin', { actions: [lock] }, NOW);
    const r = await postActions(store, 'referee', { actions: [{ id: 'action-edit', at: T0 + 3, device: 'd', kind: 'edit', target: 'action-0001', dam: 120 }, unlock] }, NOW);
    expect(r.status).toBe(403);
    expect(await count()).toBe(2);
  });
  it('une saisie après un verrou du même lot est refusée', async () => {
    const r = await postActions(store, 'referee', { actions: [lock, read('action-0002')] }, NOW);
    expect(r.status).toBe(403);
    expect(await count()).toBe(0);
  });
});

describe('course remise à zéro', () => {
  it("une tablette restée sur l'ancienne course est refusée", async () => {
    await store.saveSettings({ epoch: 7 });
    const stale = await postActions(store, 'referee', { epoch: 6, actions: [read('action-0001')] }, NOW);
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({ error: 'epoch', epoch: 7 });
    expect((await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW)).status).toBe(409);
    expect(await count()).toBe(0);
    expect((await postActions(store, 'referee', { epoch: 7, actions: [read('action-0001')] }, NOW)).status).toBe(200);
  });
  it('sans remise à zéro, la génération est 0 et peut être omise', async () => {
    expect((await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW)).status).toBe(200);
    expect((await postActions(store, 'referee', { epoch: 0, actions: [read('action-0002')] }, NOW)).status).toBe(200);
  });
  it('une saisie refusée est nommée dans la réponse', async () => {
    const r = await postActions(store, 'referee', { actions: [read('action-0001'), read('action-0002', { teamId: 'Z' })] }, NOW);
    expect(r.body).toEqual({ error: 'bad_action', id: 'action-0002' });
  });
});

describe('état public', () => {
  it("renvoie seulement la version quand rien n'a changé", async () => {
    const full = await publicState(store, null, NOW);
    expect(full).toHaveProperty('teams');
    const same = await publicState(store, full.v, NOW);
    expect(same).toEqual({ v: full.v, serverNow: NOW });
    await postActions(store, 'referee', { actions: [read('action-0001')] }, NOW);
    expect(await publicState(store, full.v, NOW)).toHaveProperty('teams');
  });
});
