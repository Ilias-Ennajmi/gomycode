import { beforeEach, describe, expect, it } from 'vitest';
import { postActions, postProof, publicState, refereeView, runAutoPublish } from '@/core/api';
import type { PublicSnapshot } from '@/core/snapshot';
import { MemoryStore } from '@/core/store-memory';
import type { Actor } from '@/core/session';
import type { Referee } from '@/core/types';
import { T0, runner, team } from './helpers';

const NOW = T0 + 60_000;
const referee = (over: Partial<Referee> = {}): Referee => ({ id: 'ref-A', name: 'Sara', teamId: 'A', codeHash: 'h', active: true, sort: 0, gen: 1, ...over });
const ADMIN: Actor = { role: 'admin' };
const REF: Actor = { role: 'referee', referee: referee() };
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
    const r = await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ stored: ['action-0001'] });
    expect((await store.load()).actions[0]).toMatchObject({ kind: 'reading', dam: 100, actor: 'referee', device: 'tablette-1' });
  });

  it('équipe inconnue : 400 et rien de stocké, même les actions valables du lot', async () => {
    const r = await postActions(store, REF, { actions: [read('action-0001'), read('action-0002', { teamId: 'Z' })] }, NOW);
    expect(r.status).toBe(400);
    expect(await count()).toBe(0);
  });

  it("coureur d'une autre équipe : 400", async () => {
    expect((await postActions(store, REF, { actions: [read('action-0001', { runnerId: 'q1' })] }, NOW)).status).toBe(400);
  });

  it.each([
    ['distance décimale', { dam: 12.5 }],
    ['distance négative', { dam: -1 }],
    ['distance texte', { dam: '100' }],
    ['heure absente', { at: undefined }],
    ['identifiant trop court', { id: 'x' }],
    ['genre inconnu', { kind: 'explode' }],
  ])('%s : 400', async (_n, over) => {
    expect((await postActions(store, REF, { actions: [read('action-0001', over)] }, NOW)).status).toBe(400);
    expect(await count()).toBe(0);
  });

  it('relevé antidaté de plus de six heures avant le départ : 400, rien de stocké', async () => {
    const r = await postActions(store, REF, { actions: [read('action-old1', { at: T0 - 7 * 3_600_000 })] }, NOW);
    expect(r.status).toBe(400);
    expect(await count()).toBe(0);
  });

  it('correction vers une heure absurde : 400', async () => {
    await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    const r = await postActions(store, REF, { actions: [{ id: 'action-edit1', at: NOW, kind: 'edit', target: 'action-0001', newAt: 1 }] }, NOW);
    expect(r.status).toBe(400);
  });

  it('corps illisible : 400', async () => {
    for (const body of [null, {}, { actions: 'x' }, { actions: [null] }]) {
      expect((await postActions(store, REF, body, NOW)).status).toBe(400);
    }
  });

  it("une heure dans le futur est ramenée à maintenant", async () => {
    await postActions(store, REF, { actions: [read('action-0001', { at: NOW + 3_600_000 })] }, NOW);
    expect((await store.load()).actions[0].at).toBe(NOW + 5000);
  });

  it('les champs en trop ne sont pas stockés', async () => {
    await postActions(store, REF, { actions: [read('action-0001', { actor: 'admin', seq: 999, evil: '<script>' })] }, NOW);
    const a = (await store.load()).actions[0] as unknown as Record<string, unknown>;
    expect(a.actor).toBe('referee');
    expect(a.seq).toBe(1);
    expect(a.evil).toBeUndefined();
  });

  it('course verrouillée : seul le déverrouillage passe', async () => {
    await postActions(store, ADMIN, { actions: [{ id: 'action-lock', at: T0, device: 'd', kind: 'lock' }] }, NOW);
    const refused = await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    expect(refused.status).toBe(403);
    expect(refused.body).toEqual({ error: 'locked' });
    const unlock = await postActions(store, ADMIN, { actions: [{ id: 'action-unlk', at: T0 + 1, device: 'd', kind: 'unlock' }] }, NOW);
    expect(unlock.status).toBe(200);
    expect((await postActions(store, REF, { actions: [read('action-0001')] }, NOW)).status).toBe(200);
  });

  it("annuler une action du même lot est permis, une cible inconnue non", async () => {
    const ok = await postActions(store, REF, { actions: [read('action-0001'), { id: 'action-void', at: T0 + 1, device: 'd', kind: 'void', target: 'action-0001' }] }, NOW);
    expect(ok.status).toBe(200);
    const bad = await postActions(store, REF, { actions: [{ id: 'action-vd02', at: T0 + 2, device: 'd', kind: 'void', target: 'action-9999' }] }, NOW);
    expect(bad.status).toBe(400);
  });

  it('un ajustement exige un motif', async () => {
    const adj = (reason: string) => ({ id: `action-adj${reason.length}`, at: T0, device: 'd', kind: 'adjust', teamId: 'A', dam: -200, reason });
    expect((await postActions(store, ADMIN, { actions: [adj('')] }, NOW)).status).toBe(400);
    expect((await postActions(store, ADMIN, { actions: [adj('pénalité')] }, NOW)).status).toBe(200);
  });
});

describe('verrou évalué au fil du lot', () => {
  const lock = { id: 'action-lock', at: T0, device: 'd', kind: 'lock' };
  const unlock = { id: 'action-unlk', at: T0 + 2, device: 'd', kind: 'unlock' };
  it('déverrouiller puis corriger dans le même lot est accepté', async () => {
    await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    await postActions(store, ADMIN, { actions: [lock] }, NOW);
    const r = await postActions(store, ADMIN, { actions: [unlock, { id: 'action-edit', at: T0 + 3, device: 'd', kind: 'edit', target: 'action-0001', dam: 120 }] }, NOW);
    expect(r.status).toBe(200);
  });
  it('corriger puis déverrouiller reste refusé', async () => {
    await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    await postActions(store, ADMIN, { actions: [lock] }, NOW);
    const r = await postActions(store, ADMIN, { actions: [{ id: 'action-edit', at: T0 + 3, device: 'd', kind: 'edit', target: 'action-0001', dam: 120 }, unlock] }, NOW);
    expect(r.status).toBe(403);
    expect(await count()).toBe(2);
  });
  it('une saisie après un verrou du même lot est refusée', async () => {
    const r = await postActions(store, ADMIN, { actions: [lock, read('action-0002')] }, NOW);
    expect(r.status).toBe(403);
    expect(await count()).toBe(0);
  });
});

describe('course remise à zéro', () => {
  it("une tablette restée sur l'ancienne course est refusée", async () => {
    await store.saveSettings({ epoch: 7 });
    const stale = await postActions(store, REF, { epoch: 6, actions: [read('action-0001')] }, NOW);
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({ error: 'epoch', epoch: 7 });
    expect((await postActions(store, REF, { actions: [read('action-0001')] }, NOW)).status).toBe(409);
    expect(await count()).toBe(0);
    expect((await postActions(store, REF, { epoch: 7, actions: [read('action-0001')] }, NOW)).status).toBe(200);
  });
  it('sans remise à zéro, la génération est 0 et peut être omise', async () => {
    expect((await postActions(store, REF, { actions: [read('action-0001')] }, NOW)).status).toBe(200);
    expect((await postActions(store, REF, { epoch: 0, actions: [read('action-0002')] }, NOW)).status).toBe(200);
  });
  it('une saisie refusée est nommée dans la réponse', async () => {
    const r = await postActions(store, REF, { actions: [read('action-0001'), read('action-0002', { teamId: 'Z' })] }, NOW);
    expect(r.body).toEqual({ error: 'bad_action', reason: 'bad', id: 'action-0002' });
  });
});

describe('état public', () => {
  it("renvoie seulement la version quand rien n'a changé", async () => {
    const full = await publicState(store, null, NOW);
    expect(full).toHaveProperty('teams');
    const same = await publicState(store, full.v, NOW);
    expect(same).toEqual({ v: full.v, serverNow: NOW });
    await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    expect(await publicState(store, full.v, NOW)).toHaveProperty('teams');
  });
});

describe('un arbitre, un tapis', () => {
  const start = { id: 'action-strt', at: T0, device: 'd', kind: 'start' };
  const adj = { id: 'action-adj1', at: T0, device: 'd', kind: 'adjust', teamId: 'A', dam: -100, reason: 'pénalité' };
  const refused = async (actor: Actor, action: Record<string, unknown>) => (await postActions(store, actor, { actions: [action] }, NOW)).body;

  it('marque chaque saisie du nom de son auteur, sans croire ce que dit le téléphone', async () => {
    await postActions(store, REF, { actions: [read('action-0001', { refereeId: 'quelquun-dautre', flag: 'reassigned' })] }, NOW);
    await postActions(store, ADMIN, { actions: [read('action-0002', { refereeId: 'ref-A' })] }, NOW);
    const [a, b] = (await store.load()).actions;
    expect(a.refereeId).toBe('ref-A');
    expect(a.flag).toBeUndefined();
    expect(b.refereeId).toBeNull();
  });

  it('refuse un autre tapis et nomme la saisie, sans rien stocker du lot', async () => {
    const r = await postActions(store, REF, { actions: [read('action-0001'), read('action-0002', { teamId: 'B', runnerId: 'q1' })] }, NOW);
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: 'bad_action', reason: 'scope', id: 'action-0002' });
    expect(await count()).toBe(0);
  });

  it('refuse ce qui touche toute la course : départ, verrou, pause générale, ajustement, publication', async () => {
    for (const a of [start, { ...start, id: 'action-lock', kind: 'lock' }, { ...start, id: 'action-unlk', kind: 'unlock' }, { ...start, id: 'action-paus', kind: 'pause' }, adj, { ...start, id: 'action-publ', kind: 'publish', upTo: { A: 5 } }]) {
      expect(await refused(REF, a)).toMatchObject({ error: 'bad_action', reason: 'scope' });
    }
    expect(await count()).toBe(0);
    // Plus de pause pour un arbitre, même de son propre tapis : il passe le relais à son remplaçant.
    expect((await postActions(store, REF, { actions: [{ ...start, id: 'action-paus', kind: 'pause', teamId: 'A' }] }, NOW)).status).toBe(400);
  });

  it('corrige les saisies de son binôme, jamais un ajustement de l’organisateur ni un autre tapis', async () => {
    const binome: Actor = { role: 'referee', referee: referee({ id: 'ref-A2', name: 'Omar' }) };
    await postActions(store, binome, { actions: [read('action-0001')] }, NOW);
    await postActions(store, ADMIN, { actions: [adj, read('action-000B', { teamId: 'B', runnerId: 'q1' })] }, NOW);
    expect((await postActions(store, REF, { actions: [{ id: 'action-edit', at: T0 + 1, device: 'd', kind: 'edit', target: 'action-0001', dam: 120 }] }, NOW)).status).toBe(200);
    expect(await refused(REF, { id: 'action-vd01', at: T0 + 1, device: 'd', kind: 'void', target: 'action-adj1' })).toMatchObject({ reason: 'scope' });
    expect(await refused(REF, { id: 'action-vd02', at: T0 + 1, device: 'd', kind: 'void', target: 'action-000B' })).toMatchObject({ reason: 'scope' });
  });

  it('reçoit, en la signalant, une saisie faite avant un changement de tapis', async () => {
    const moved: Actor = { role: 'referee', referee: referee({ teamId: 'B', prevTeamId: 'A', movedAt: T0 + 10 }) };
    expect((await postActions(store, moved, { actions: [read('action-0001', { at: T0 + 5 })] }, NOW)).status).toBe(200);
    expect((await store.load()).actions[0]).toMatchObject({ flag: 'reassigned', refereeId: 'ref-A' });
    expect(await refused(moved, read('action-0002', { at: T0 + 20 }))).toMatchObject({ reason: 'scope' });
  });

  it("un arbitre changé de tapis n'écrit plus sur l'ancien passé l'heure de vidage, même en antidatant", async () => {
    const moved: Actor = { role: 'referee', referee: referee({ teamId: 'B', prevTeamId: 'A', movedAt: T0 + 10 }) };
    expect(await postActions(store, moved, { actions: [read('action-0001', { at: T0 + 5 })] }, T0 + 2 * 3_600_000)).toMatchObject({ status: 400, body: { reason: 'scope' } });
  });

  it('un arbitre désactivé ne rend que ses saisies d’avant', async () => {
    const off: Actor = { role: 'referee', referee: referee({ active: false, deactivatedAt: T0 + 10 }) };
    expect((await postActions(store, off, { actions: [read('action-0001', { at: T0 + 5 })] }, NOW)).status).toBe(200);
    expect(await refused(off, read('action-0002', { at: T0 + 20 }))).toMatchObject({ reason: 'scope' });
  });

  it('la publication est réservée à l’organisateur, vérifiée, et permise course verrouillée', async () => {
    const pub = (upTo: unknown) => ({ id: `action-pub${JSON.stringify(upTo).length}`, at: T0 + 1, device: 'd', kind: 'publish', upTo });
    expect(await refused(ADMIN, pub({ Z: 1 }))).toMatchObject({ reason: 'bad' });
    expect(await refused(ADMIN, pub({ A: -1 }))).toMatchObject({ reason: 'bad' });
    expect(await refused(ADMIN, pub({}))).toMatchObject({ reason: 'bad' });
    await postActions(store, ADMIN, { actions: [{ id: 'action-lock', at: T0, device: 'd', kind: 'lock' }] }, NOW);
    expect((await postActions(store, ADMIN, { actions: [pub({ A: 1, B: 1 })] }, NOW)).status).toBe(200);
  });
});

describe('ce que reçoit la page d’arbitrage', () => {
  it('un arbitre ne reçoit que son tapis, et personne ne reçoit les codes', async () => {
    await store.saveReferee(referee());
    await store.saveReferee(referee({ id: 'ref-B', teamId: 'B', codeHash: 'secret-b' }));
    await store.addNudge({ id: 'n1', teamId: 'B', at: T0, text: 'vite' });
    await postActions(store, ADMIN, { actions: [
      { id: 'action-strt', at: T0, device: 'd', kind: 'start' }, read('action-0001'), read('action-000B', { teamId: 'B', runnerId: 'q1' }),
      { id: 'action-edtB', at: T0 + 1, device: 'd', kind: 'edit', target: 'action-000B', dam: 5 }, { id: 'action-publ', at: T0 + 2, device: 'd', kind: 'publish', upTo: { A: 9, B: 9 } },
    ] }, NOW);
    const data = await store.load();
    const v = refereeView(data, REF);
    expect(v.teams.map((t) => t.id)).toEqual(['A']);
    expect(v.runners.map((r) => r.id)).toEqual(['r1']);
    expect(v.runners.every((r) => !('phone' in r) || r.phone === '')).toBe(true); // pas de téléphone chez l'arbitre
    expect(v.actions.map((a) => a.id)).toEqual(['action-strt', 'action-0001']);
    expect(v.nudges).toEqual([]);
    expect(v.referees.map((r) => r.id)).toEqual(['ref-A']);
    expect(v.me).toEqual({ id: 'ref-A', name: 'Sara', teamId: 'A', teamIds: ['A'] });
    expect(JSON.stringify(v)).not.toMatch(/secret-b|"codeHash":"h"/);
    const all = refereeView(data, ADMIN);
    expect(all.teams).toHaveLength(2);
    expect(JSON.stringify(all)).not.toMatch(/secret-b/);
  });

  it('les copies chiffrées des codes et du mot de passe ne quittent jamais le serveur', async () => {
    await store.saveReferee(referee({ codeSeal: 'SEAL-A' }));
    await store.saveSettings({ vault: { admin: 'SEAL-ADMIN' } });
    const data = await store.load();
    for (const v of [refereeView(data, REF), refereeView(data, ADMIN)]) {
      expect(JSON.stringify(v)).not.toMatch(/SEAL-/);
    }
  });
});

describe('ce que voit le public', () => {
  const go = async () => {
    await postActions(store, ADMIN, { actions: [{ id: 'action-strt', at: T0, device: 'd', kind: 'start' }, read('action-0001', { dam: 0 }), read('action-000B', { teamId: 'B', runnerId: 'q1', dam: 0 })] }, T0);
  };
  const snap = async (now: number) => (await publicState(store, null, now)) as PublicSnapshot;

  it('avant toute publication : zéro kilomètre, mais le coureur sur le tapis', async () => {
    await go();
    await postActions(store, REF, { actions: [read('action-0002', { at: T0 + 60_000, dam: 300 })] }, T0 + 60_000);
    const s = await snap(T0 + 2 * 60_000);
    expect(s.publishedAt).toBeNull();
    expect(s.teams.map((t) => t.totalDam)).toEqual([0, 0]);
    expect(s.combinedDam).toBe(0);
    expect(s.teams.find((t) => t.id === 'A')?.currentRunnerId).toBe('r1');
    expect(JSON.stringify(s)).not.toContain('300');
  });

  it('la publication révèle les chiffres, puis les suivants attendent', async () => {
    await go();
    await postActions(store, REF, { actions: [read('action-0002', { at: T0 + 60_000, dam: 300 })] }, T0 + 60_000);
    const seq = (await store.load()).actions.at(-1)!.seq;
    await postActions(store, ADMIN, { actions: [{ id: 'action-publ', at: T0 + 2 * 60_000, device: 'd', kind: 'publish', upTo: { A: seq } }] }, T0 + 2 * 60_000);
    await postActions(store, REF, { actions: [read('action-0003', { at: T0 + 3 * 60_000, dam: 500 })] }, T0 + 3 * 60_000);
    const s = await snap(T0 + 4 * 60_000);
    expect(s.publishedAt).toBe(T0 + 2 * 60_000);
    expect(s.teams.find((t) => t.id === 'A')?.totalDam).toBe(300);
    expect(s.runners.find((r) => r.id === 'r1')?.runMs).toBe(2 * 60_000);
  });

  it('sans organisateur, le tour se publie tout seul une fois le délai passé', async () => {
    await store.saveSettings({ startAt: T0, endAt: T0 + 12 * 3_600_000 });
    await go();
    await postActions(store, REF, { actions: [read('action-0002', { at: T0 + 15 * 60_000, dam: 300 })] }, T0 + 15 * 60_000);
    expect((await snap(T0 + 19 * 60_000)).teams.find((t) => t.id === 'A')?.totalDam).toBe(0);
    await runAutoPublish(store, T0 + 20 * 60_000, true);
    await runAutoPublish(store, T0 + 20 * 60_000 + 500, true);
    const s = await snap(T0 + 21 * 60_000);
    expect(s.teams.find((t) => t.id === 'A')?.totalDam).toBe(300);
    expect((await store.load()).actions.filter((a) => a.kind === 'publish')).toHaveLength(1);
  });
});

describe('photo justificative', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const proof = (over: Record<string, unknown> = {}) => ({ actionId: 'action-0001', dataUrl: PNG, takenAt: NOW, ...over });
  beforeEach(async () => {
    await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
  });

  it('sans session : 401', async () => {
    expect((await postProof(store, null, proof())).status).toBe(401);
  });
  it("le binôme ne peut pas joindre une photo au relevé de l'autre", async () => {
    const binome: Actor = { role: 'referee', referee: referee({ id: 'ref-A2', name: 'Omar' }) };
    expect((await postProof(store, binome, proof())).status).toBe(403);
  });
  it("l'arbitre du tapis joint sa photo, avec son nom et l'heure de la prise", async () => {
    expect((await postProof(store, REF, proof())).status).toBe(200);
    expect((await store.load()).proofs).toMatchObject([{ actionId: 'action-0001', refereeId: 'ref-A', takenAt: NOW }]);
    expect(await store.getProof('action-0001')).not.toBeNull();
  });
  it('renvoyée deux fois, la photo est gardée une fois', async () => {
    await postProof(store, REF, proof());
    expect((await postProof(store, REF, proof({ takenAt: NOW + 5 }))).status).toBe(200);
    expect((await store.load()).proofs).toMatchObject([{ takenAt: NOW }]);
  });
  it("un arbitre d'un autre tapis est refusé", async () => {
    const other: Actor = { role: 'referee', referee: referee({ id: 'ref-B', teamId: 'B' }) };
    expect((await postProof(store, other, proof())).status).toBe(403);
  });
  it("le relevé pas encore arrivé : 409, le téléphone réessaiera", async () => {
    expect((await postProof(store, REF, proof({ actionId: 'action-9999' }))).status).toBe(409);
  });
  it('refuse ce qui n\'est pas une image, ou une image trop lourde', async () => {
    expect((await postProof(store, REF, proof({ dataUrl: 'data:text/html;base64,PGI+' }))).status).toBe(400);
    expect((await postProof(store, REF, proof({ dataUrl: PNG + 'A'.repeat(600_000) }))).status).toBe(413);
  });
});

describe('retours de relecture', () => {
  it("une panne du magasin pendant l'envoi d'une photo n'est pas prise pour une mauvaise image", async () => {
    await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    store.putProof = async () => { throw new Error('réseau'); };
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    expect((await postProof(store, REF, { actionId: 'action-0001', dataUrl: PNG, takenAt: NOW })).status).toBe(503);
  });
  it("une correction ne peut pas attribuer le relais au coureur d'une autre équipe", async () => {
    await postActions(store, REF, { actions: [read('action-0001')] }, NOW);
    const edit = (runnerId: string) => ({ id: 'action-0002', at: NOW, device: 't', kind: 'edit', target: 'action-0001', runnerId });
    expect((await postActions(store, REF, { actions: [edit('q1')] }, NOW)).status).toBe(400);
    expect((await postActions(store, ADMIN, { actions: [edit('q1')] }, NOW)).status).toBe(400);
    expect((await postActions(store, REF, { actions: [edit('r1')] }, NOW)).status).toBe(200);
  });
  it("un arbitre désactivé ne vide sa file que dans l'heure, et ses saisies sont signalées", async () => {
    const off = (deactivatedAt: number): Actor => ({ role: 'referee', referee: referee({ active: false, deactivatedAt }) });
    const old = read('action-0001', { at: NOW - 5 * 3_600_000 });
    expect((await postActions(store, off(NOW - 4 * 3_600_000), { actions: [old] }, NOW)).status).toBe(400);
    const r = await postActions(store, off(NOW - 60_000), { actions: [read('action-0002', { at: NOW - 120_000 })] }, NOW);
    expect(r.status).toBe(200);
    expect((await store.load()).actions[0]).toMatchObject({ flag: 'reassigned' });
  });
});

describe('arbitre de secours sur plusieurs tapis', () => {
  const BACKUP: Actor = { role: 'referee', referee: referee({ id: 'ref-S', name: 'Secours', extraTeamIds: ['B'] }) };
  it('saisit sur son tapis et sur celui où il est en secours', async () => {
    await postActions(store, ADMIN, { actions: [{ id: 'action-strt', at: T0, device: 'd', kind: 'start' }] }, NOW);
    expect((await postActions(store, BACKUP, { actions: [read('action-0001')] }, NOW)).status).toBe(200);
    expect((await postActions(store, BACKUP, { actions: [read('action-000B', { teamId: 'B', runnerId: 'q1' })] }, NOW)).status).toBe(200);
    expect((await store.load()).actions.filter((a) => a.refereeId === 'ref-S').map((a) => a.id)).toEqual(['action-0001', 'action-000B']);
  });
  it('reçoit ses deux tapis, et pas les autres', async () => {
    await store.saveReferee(referee({ id: 'ref-S', name: 'Secours', extraTeamIds: ['B'] }));
    const v = refereeView(await store.load(), BACKUP);
    expect(v.teams.map((t) => t.id).sort()).toEqual(['A', 'B']);
    expect(v.me).toMatchObject({ teamId: 'A', teamIds: ['A', 'B'] });
  });
  it('un arbitre sans secours reste refusé sur un autre tapis', async () => {
    await postActions(store, ADMIN, { actions: [{ id: 'action-strt', at: T0, device: 'd', kind: 'start' }] }, NOW);
    expect((await postActions(store, REF, { actions: [read('action-000B', { teamId: 'B', runnerId: 'q1' })] }, NOW)).status).toBe(400);
  });
});

describe('titulaire et remplaçant', () => {
  const SUB: Actor = { role: 'referee', referee: referee({ id: 'ref-R', name: 'Rémi', reserve: true, sort: 1 }) };
  const take = (id: string, holderId: string, teamId = 'A') => ({ id, at: T0, device: 'd', kind: 'duty', teamId, holderId });
  beforeEach(async () => {
    await store.saveReferee(referee());
    await store.saveReferee(referee({ id: 'ref-R', name: 'Rémi', reserve: true, sort: 1 }));
  });
  it('le remplaçant prend le tapis pour lui-même', async () => {
    expect((await postActions(store, SUB, { actions: [take('action-dut1', 'ref-R')] }, NOW)).status).toBe(200);
    expect((await store.load()).actions[0]).toMatchObject({ kind: 'duty', holderId: 'ref-R', refereeId: 'ref-R' });
  });
  it("jamais au nom d'un autre, ni sur un tapis qui n'est pas le sien", async () => {
    expect((await postActions(store, SUB, { actions: [take('action-dut1', 'ref-A')] }, NOW)).status).toBe(400);
    expect((await postActions(store, SUB, { actions: [take('action-dut2', 'ref-R', 'B')] }, NOW)).status).toBe(400);
  });
  it("l'arbitre au tapis le passe à son remplaçant, et le remplaçant le rend", async () => {
    expect((await postActions(store, REF, { actions: [take('action-dut1', 'ref-R')] }, NOW)).status).toBe(200);
    expect((await store.load()).actions[0]).toMatchObject({ kind: 'duty', holderId: 'ref-R', refereeId: 'ref-A' });
    expect((await postActions(store, SUB, { actions: [take('action-dut2', 'ref-A')] }, NOW)).status).toBe(200);
  });
  it("une fois le relais passé, l'ancien arbitre ne peut plus le donner", async () => {
    await postActions(store, REF, { actions: [take('action-dut1', 'ref-R')] }, NOW);
    expect((await postActions(store, REF, { actions: [take('action-dut2', 'ref-R')] }, NOW)).status).toBe(400);
  });
  it("jamais à un arbitre d'un autre tapis, ni à un arbitre désactivé", async () => {
    await store.saveReferee(referee({ id: 'ref-B', name: 'Bilal', teamId: 'B' }));
    await store.saveReferee(referee({ id: 'ref-X', name: 'Xavier', reserve: true, active: false, sort: 2 }));
    expect((await postActions(store, REF, { actions: [take('action-dut1', 'ref-B')] }, NOW)).status).toBe(400);
    expect((await postActions(store, REF, { actions: [take('action-dut2', 'ref-X')] }, NOW)).status).toBe(400);
  });
  it('un remplaçant de secours (autre tapis principal) peut recevoir le tapis', async () => {
    await store.saveReferee(referee({ id: 'ref-F', name: 'Fatima', teamId: 'B', extraTeamIds: ['A'], reserve: true, sort: 3 }));
    expect((await postActions(store, REF, { actions: [take('action-dut1', 'ref-F')] }, NOW)).status).toBe(200);
  });
  it("l'organisateur met qui il veut au tapis, même course verrouillée", async () => {
    await postActions(store, ADMIN, { actions: [{ id: 'action-strt', at: T0, device: 'd', kind: 'start' }, { id: 'action-lock', at: T0, device: 'd', kind: 'lock' }] }, NOW);
    expect((await postActions(store, ADMIN, { actions: [take('action-dut1', 'ref-R')] }, NOW)).status).toBe(200);
  });
  it('le remplaçant reçoit qui tient le tapis ; le public, jamais', async () => {
    await postActions(store, SUB, { actions: [take('action-dut1', 'ref-R')] }, NOW);
    const v = refereeView(await store.load(), REF);
    expect(v.actions.map((a) => a.kind)).toEqual(['duty']);
    expect(v.referees.map((r) => r.id).sort()).toEqual(['ref-A', 'ref-R']);
  });
});
