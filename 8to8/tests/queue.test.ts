import { describe, expect, it } from 'vitest';
import { createClock, isCachedResponse } from '@/client/clock';
import { createQueue, type KV } from '@/client/queue';
import type { NewAction } from '@/core/types';

function memoryKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}
const act = (id: string): NewAction => ({ id, at: 1, device: 't', kind: 'start' });
const ok = async () => ({ state: 'ok' as const });

describe("file d'attente de l'arbitre", () => {
  it("garde l'ordre et retire ce que le serveur a reçu", async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    q.enqueue(act('a2'));
    const sent: string[][] = [];
    const res = await q.flush(async (batch) => {
      sent.push(batch.map((a) => a.id));
      return { state: 'ok' };
    });
    expect(res.state).toBe('ok');
    expect(sent).toEqual([['a1', 'a2']]);
    expect(q.pending()).toEqual([]);
  });

  it('une coupure réseau ne perd rien', async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    q.enqueue(act('a2'));
    expect((await q.flush(async () => ({ state: 'offline' }))).state).toBe('offline');
    expect((await q.flush(async () => { throw new Error('réseau'); })).state).toBe('offline');
    expect(q.pending().map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('survit à un rechargement de la page', () => {
    const kv = memoryKV();
    createQueue(kv).enqueue(act('a1'));
    const again = createQueue(kv);
    again.enqueue(act('a2'));
    expect(again.pending().map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it("une action saisie pendant l'envoi n'est ni perdue ni retirée à tort : elle part au paquet suivant", async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    const batches: string[][] = [];
    await q.flush(async (batch) => {
      batches.push(batch.map((a) => a.id));
      if (batches.length === 1) q.enqueue(act('a2'));
      return { state: 'ok' };
    });
    expect(batches).toEqual([['a1'], ['a2']]);
    expect(q.pending()).toEqual([]);
    expect(q.sent().map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it("ce qui est envoyé reste visible tant que le serveur ne l'a pas rendu", async () => {
    const kv = memoryKV();
    const q = createQueue(kv);
    q.enqueue(act('a1'));
    q.enqueue(act('a2'));
    await q.flush(ok);
    expect(q.sent().map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(createQueue(kv).sent().map((a) => a.id)).toEqual(['a1', 'a2']);
    q.settle(new Set(['a1']));
    expect(q.sent().map((a) => a.id)).toEqual(['a2']);
  });

  it('envoie par paquets de 200 au plus, dans l’ordre', async () => {
    const q = createQueue(memoryKV());
    for (let i = 0; i < 450; i++) q.enqueue(act(`a${i}`));
    const sizes: number[] = [];
    const first: string[] = [];
    await q.flush(async (batch) => {
      sizes.push(batch.length);
      first.push(batch[0].id);
      return { state: 'ok' };
    });
    expect(sizes).toEqual([200, 200, 50]);
    expect(first).toEqual(['a0', 'a200', 'a400']);
    expect(q.pending()).toEqual([]);
  });

  it("une saisie refusée est nommée ; l'écarter laisse passer les autres", async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    q.enqueue(act('bad'));
    q.enqueue(act('a3'));
    const res = await q.flush(async () => ({ state: 'rejected', badId: 'bad' }));
    expect(res).toEqual({ state: 'rejected', badId: 'bad' });
    expect(q.pending()).toHaveLength(3);
    q.drop('bad');
    await q.flush(ok);
    expect(q.pending()).toEqual([]);
    expect(q.sent().map((a) => a.id)).toEqual(['a1', 'a3']);
  });

  it('tout vider (course remise à zéro)', async () => {
    const q = createQueue(memoryKV());
    q.enqueue(act('a1'));
    await q.flush(ok);
    q.enqueue(act('a2'));
    q.clear();
    expect(q.pending()).toEqual([]);
    expect(q.sent()).toEqual([]);
  });

  it('un stockage abîmé repart à vide sans planter', () => {
    const kv = memoryKV();
    kv.setItem('e8_queue', '{pas du json');
    expect(createQueue(kv).pending()).toEqual([]);
  });
});

describe('horloge du serveur', () => {
  it('corrige une tablette qui avance de 7 minutes', () => {
    const SERVER = 1_800_000_000_000;
    let device = SERVER + 7 * 60_000;
    const clock = createClock(() => device);
    const sentAt = device;
    device += 80;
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
    clock.sync(5000, 1000, 1010);
    clock.sync(9000, 1000, 3000);
    device = 1010;
    expect(clock.now()).toBe(5005);
  });

  it('retrouve son décalage après un rechargement hors ligne', () => {
    const kv = memoryKV();
    const SERVER = 1_800_000_000_000;
    const device = SERVER + 4 * 60_000;
    createClock(() => device, kv).sync(SERVER, device, device);
    expect(createClock(() => device + 5000, kv).now()).toBe(SERVER + 5000);
  });

  it('ignore une réponse servie par un cache', () => {
    expect(isCachedResponse(new Headers({ age: '3' }))).toBe(true);
    expect(isCachedResponse(new Headers({ 'x-vercel-cache': 'HIT' }))).toBe(true);
    expect(isCachedResponse(new Headers({ 'x-vercel-cache': 'STALE' }))).toBe(true);
    expect(isCachedResponse(new Headers({ 'x-vercel-cache': 'MISS', age: '0' }))).toBe(false);
    expect(isCachedResponse(new Headers())).toBe(false);
  });
});
