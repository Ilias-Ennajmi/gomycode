'use client';

import { fetchT } from '@/client/net';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Rafraîchit la page quand la course a changé. On ne demande au serveur que le numéro de version
 * (réponse minuscule) ; la page entière n'est recalculée que s'il a bougé, ou à intervalle régulier
 * pour les valeurs qui dépendent de l'heure.
 */
export function AutoRefresh({ ms, every = 60_000 }: { ms: number; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    let version: number | null = null;
    let last = Date.now();
    const t = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetchT(`/api/state?v=${version ?? 0}`, { cache: 'no-store' });
        const body = (await res.json()) as { v: number };
        const changed = version !== null && body.v !== version;
        version = body.v;
        if (changed || Date.now() - last > every) {
          last = Date.now();
          router.refresh();
        }
      } catch {
        // Réseau coupé : on réessaie au prochain tour.
      }
    }, ms);
    return () => clearInterval(t);
  }, [router, ms, every]);
  return null;
}
