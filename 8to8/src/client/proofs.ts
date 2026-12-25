import type { Id } from '@/core/types';

export type ProofItem = { actionId: Id; takenAt: number; dataUrl: string };
export type ProofSend = 'ok' | 'later' | 'drop';

const DB = 'e8_proofs';
const STORE = 'queue';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'actionId' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<V>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<V>): Promise<V> {
  return open().then(
    (db) =>
      new Promise<V>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

/**
 * Photos justificatives en attente d'envoi. Elles pèsent trop pour le stockage simple du navigateur :
 * elles vont dans sa base locale, et survivent au rechargement comme au hors-ligne.
 * Rien ici ne touche à la file des relevés : une photo perdue ne perd jamais un chiffre.
 */
export const proofs = {
  add: (p: ProofItem): Promise<unknown> => run('readwrite', (s) => s.put(p)),
  pending: (): Promise<ProofItem[]> => run('readonly', (s) => s.getAll() as IDBRequest<ProofItem[]>),
  remove: (actionId: Id): Promise<unknown> => run('readwrite', (s) => s.delete(actionId)),
  clear: (): Promise<unknown> => run('readwrite', (s) => s.clear()),
  /** Envoie ce qui attend. `later` : on réessaiera (hors ligne, ou relevé pas encore arrivé au serveur). */
  async flush(send: (p: ProofItem) => Promise<ProofSend>): Promise<number> {
    // Un seul envoi à la fois : un téléversement lent ne se superpose pas au suivant.
    if (busy) return (await proofs.pending()).length;
    busy = true;
    try {
      return await flushAll(send);
    } finally {
      busy = false;
    }
  },
};

let busy = false;

async function flushAll(send: (p: ProofItem) => Promise<ProofSend>): Promise<number> {
  {
    let left = 0;
    for (const p of await proofs.pending()) {
      let res: ProofSend = 'later';
      try {
        res = await send(p);
      } catch {
        res = 'later';
      }
      if (res === 'later') left += 1;
      else await proofs.remove(p.actionId);
    }
    return left;
  }
}
