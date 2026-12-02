import { describe, expect, it } from 'vitest';
import { createQueue, type KV } from '@/client/queue';
import { createClock } from '@/client/clock';
import type { NewAction } from '@/core/types';

function memoryKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}
const act = (id: string): NewAction => ({ id, at: 1, device: 't', kind: 'start' });

describe("file d'attente de l'arbitre", () => {
  it("garde l'ordre et retire ce que le serveur a reçu", async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    q.enqueue(act('a2'));
    const sent: string[][] = [];
    await q.flush(async (batch) => {
      sent.push(batch.map((a) => a.id));
      return 'ok';
    });
    expect(sent).toEqual([['a1', 'a2']]);
    expect(q.pending()).toEqual([]);
  });

  it('une coupure réseau ne perd rien', async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    q.enqueue(act('a2'));
    const state = await q.flush(async () => 'offline');
    expect(state).toBe('offline');
    expect(q.pending().map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('survit à un rechargement de la page', () => {
    const kv = memoryKV();
    createQueue(kv).enqueue(act('a1'));
    const again = createQueue(kv);
    again.enqueue(act('a2'));
    expect(again.pending().map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it("une action saisie pendant l'envoi reste en attente", async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    await q.flush(async () => {
      q.enqueue(act('a2'));
      return 'ok';
    });
    expect(q.pending().map((a) => a.id)).toEqual(['a2']);
  });

  it("un lot refusé par le serveur est signalé et gardé", async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    expect(await q.flush(async () => 'rejected')).toBe('rejected');
    expect(q.pending()).toHaveLength(1);
    q.drop('a1');
    expect(q.pending()).toEqual([]);
  });

  it('un stockage abîmé repart à vide sans planter', () => {
    const kv = memoryKV();
    kv.setItem('e8_queue', '{pas du json');
    expect(createQueue(kv).pending()).toEqual([]);
  });
});

describe('horloge du serveur', () => {
  it("corrige une tablette qui avance de 7 minutes", () => {
    const SERVER = 1_800_000_000_000;
    let device = SERVER + 7 * 60_000;
    const clock = createClock(() => device);
    const sentAt = device;
    device += 80; // aller-retour réseau
    clock.sync(SERVER + 40, sentAt, device);
    device += 10_000;
    expect(Math.abs(clock.now() - (SERVER + 80 + 10_000))).toBeLessThanOrEqual(50);
  });

  it('avant toute réponse, utilise l’heure de la tablette', () => {
    expect(createClock(() => 1234).now()).toBe(1234);
  });

  it('garde la mesure la plus précise', () => {
    let device = 1000;
    const clock = createClock(() => device);
    clock.sync(5000, 1000, 1010); // aller-retour 10 ms
    clock.sync(9000, 1000, 3000); // aller-retour 2 s : mesure floue, ignorée
    device = 1010;
    expect(clock.now()).toBe(5005);
  });
});
