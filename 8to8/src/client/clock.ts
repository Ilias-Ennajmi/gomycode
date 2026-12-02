/**
 * Heure du serveur vue depuis l'appareil. L'horloge d'une tablette peut être fausse de plusieurs
 * minutes : toutes les heures saisies et tous les chronos passent par ici.
 */
export function createClock(deviceNow: () => number = Date.now) {
  let offset = 0;
  let bestRtt = Infinity;
  let measuredAt = 0;
  const STALE_MS = 5 * 60_000;

  return {
    /** À appeler à chaque réponse du serveur qui porte son heure. */
    sync(serverNow: number, sentAt: number, receivedAt: number): void {
      const rtt = Math.max(0, receivedAt - sentAt);
      const fresh = receivedAt - measuredAt > STALE_MS;
      if (rtt > bestRtt * 1.5 && !fresh) return;
      offset = serverNow - (sentAt + rtt / 2);
      bestRtt = rtt;
      measuredAt = receivedAt;
    },
    now(): number {
      return Math.round(deviceNow() + offset);
    },
  };
}

export type Clock = ReturnType<typeof createClock>;
export const clock = createClock();
