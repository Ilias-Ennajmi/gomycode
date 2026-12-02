import type { KV } from './queue';

const KEY = 'e8_clock';

/**
 * Heure du serveur vue depuis l'appareil. L'horloge d'une tablette peut être fausse de plusieurs
 * minutes : toutes les heures saisies et tous les chronos passent par ici. Le décalage mesuré est
 * gardé dans le stockage du navigateur, pour rester juste après un rechargement sans réseau.
 */
export function createClock(deviceNow: () => number = Date.now, kv?: KV | null) {
  let offset = 0;
  let bestRtt = Infinity;
  let measuredAt = 0;
  const STALE_MS = 5 * 60_000;

  try {
    const saved = Number(kv?.getItem(KEY));
    if (Number.isFinite(saved)) offset = saved;
  } catch {
    // Stockage indisponible : on repart de l'heure de l'appareil.
  }

  return {
    /** À appeler à chaque réponse fraîche du serveur qui porte son heure. */
    sync(serverNow: number, sentAt: number, receivedAt: number): void {
      const rtt = Math.max(0, receivedAt - sentAt);
      const fresh = receivedAt - measuredAt > STALE_MS;
      if (rtt > bestRtt * 1.5 && !fresh) return;
      offset = serverNow - (sentAt + rtt / 2);
      bestRtt = rtt;
      measuredAt = receivedAt;
      try {
        kv?.setItem(KEY, String(Math.round(offset)));
      } catch {
        // Stockage plein : le décalage reste en mémoire.
      }
    },
    now(): number {
      return Math.round(deviceNow() + offset);
    },
  };
}

/** Une réponse sortie d'un cache porte une heure périmée : elle ne doit pas régler l'horloge. */
export function isCachedResponse(headers: Headers): boolean {
  if (Number(headers.get('age') ?? 0) > 0) return true;
  const state = (headers.get('x-vercel-cache') ?? '').toUpperCase();
  return state === 'HIT' || state === 'STALE' || state === 'REVALIDATED';
}

export type Clock = ReturnType<typeof createClock>;

function browserStorage(): KV | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export const clock = createClock(Date.now, browserStorage());
