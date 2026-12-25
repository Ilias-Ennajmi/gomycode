import type { Id, NewAction } from '@/core/types';

export type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };
export type SendState = 'ok' | 'offline' | 'rejected' | 'auth' | 'locked' | 'epoch';
export type SendResult = { state: SendState; badId?: Id };

const PENDING = 'e8_queue';
const SENT = 'e8_sent';
/** Le serveur accepte 500 actions par envoi ; on reste large. */
const CHUNK = 200;

/**
 * Actions de l'arbitre. `pending` : pas encore reçues par le serveur. `sent` : reçues, mais pas encore
 * revenues dans la course rechargée — on les garde à l'affichage pour que la tablette ne revienne jamais
 * en arrière. Tout est écrit aussitôt dans le stockage du navigateur.
 */
export function createQueue(kv: KV) {
  const read = (key: string): NewAction[] => {
    try {
      const v: unknown = JSON.parse(kv.getItem(key) ?? '[]');
      return Array.isArray(v) ? (v as NewAction[]) : [];
    } catch {
      return [];
    }
  };
  const write = (key: string, list: NewAction[]) => kv.setItem(key, JSON.stringify(list));
  let busy = false;

  return {
    pending: () => read(PENDING),
    sent: () => read(SENT),
    enqueue(a: NewAction): void {
      write(PENDING, [...read(PENDING), a]);
    },
    /** Écarte une saisie que le serveur refuse. */
    drop(id: Id): void {
      write(PENDING, read(PENDING).filter((a) => a.id !== id));
    },
    /** Oublie les actions envoyées que la course rechargée contient désormais. */
    settle(known: Set<Id>): void {
      const list = read(SENT);
      const rest = list.filter((a) => !known.has(a.id));
      if (rest.length !== list.length) write(SENT, rest);
    },
    clear(): void {
      write(PENDING, []);
      write(SENT, []);
    },
    /** Envoie ce qui attend, dans l'ordre, par paquets. S'arrête au premier paquet qui ne passe pas. */
    async flush(send: (batch: NewAction[]) => Promise<SendResult>): Promise<SendResult> {
      if (busy) return { state: 'ok' };
      busy = true;
      try {
        for (;;) {
          const batch = read(PENDING).slice(0, CHUNK);
          if (batch.length === 0) return { state: 'ok' };
          const res = await send(batch);
          if (res.state !== 'ok') return res;
          const ids = new Set(batch.map((a) => a.id));
          write(SENT, [...read(SENT), ...batch]);
          write(PENDING, read(PENDING).filter((a) => !ids.has(a.id)));
        }
      } catch {
        return { state: 'offline' };
      } finally {
        busy = false;
      }
    },
  };
}

export type Queue = ReturnType<typeof createQueue>;
