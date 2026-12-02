import type { Id, NewAction } from '@/core/types';

export type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };
export type SendResult = 'ok' | 'offline' | 'rejected' | 'auth' | 'locked';

const KEY = 'e8_queue';

/**
 * Actions de l'arbitre pas encore reçues par le serveur. Chaque saisie est écrite tout de suite
 * dans le stockage du navigateur : une coupure, un rechargement ou un redémarrage ne perdent rien.
 */
export function createQueue(kv: KV) {
  const read = (): NewAction[] => {
    try {
      const v: unknown = JSON.parse(kv.getItem(KEY) ?? '[]');
      return Array.isArray(v) ? (v as NewAction[]) : [];
    } catch {
      return [];
    }
  };
  const write = (list: NewAction[]) => kv.setItem(KEY, JSON.stringify(list));
  let busy = false;

  return {
    pending: read,
    enqueue(a: NewAction): void {
      write([...read(), a]);
    },
    drop(id: Id): void {
      write(read().filter((a) => a.id !== id));
    },
    /** Envoie tout ce qui attend, dans l'ordre. Ne retire que ce que le serveur a confirmé. */
    async flush(send: (batch: NewAction[]) => Promise<SendResult>): Promise<SendResult> {
      if (busy) return 'ok';
      const batch = read();
      if (batch.length === 0) return 'ok';
      busy = true;
      try {
        const res = await send(batch);
        if (res === 'ok') {
          const sent = new Set(batch.map((a) => a.id));
          write(read().filter((a) => !sent.has(a.id)));
        }
        return res;
      } catch {
        return 'offline';
      } finally {
        busy = false;
      }
    },
  };
}

export type Queue = ReturnType<typeof createQueue>;
