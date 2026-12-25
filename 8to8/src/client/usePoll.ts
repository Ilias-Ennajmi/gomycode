'use client';

import { useEffect, useRef, useState } from 'react';
import { clock, isCachedResponse } from './clock';
import { fetchT } from './net';

/** Sans nouvelles du serveur depuis ce délai, l'affichage se signale comme figé. */
export const STALE_MS = 10_000;

type Versioned = { v: number; serverNow: number };

/**
 * Interroge `url` toutes les `ms` millisecondes. Le serveur ne renvoie tout que si la version a changé ;
 * un rafraîchissement complet est quand même demandé de temps en temps pour les valeurs qui dépendent de l'heure.
 */
export function usePoll<T extends Versioned>(url: string, ms: number, fullEvery = 10): { data: T | null; stale: boolean } {
  const [data, setData] = useState<T | null>(null);
  const [stale, setStale] = useState(false);
  const ref = useRef<{ v: number | null; n: number; lastOk: number }>({ v: null, n: 0, lastOk: Date.now() });

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r = ref.current;
      r.n += 1;
      const full = r.v === null || r.n % fullEvery === 0;
      const sentAt = Date.now();
      try {
        const res = await fetchT(full ? url : `${url}?v=${r.v}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as T | Versioned;
        const receivedAt = Date.now();
        if (!isCachedResponse(res.headers)) clock.sync(body.serverNow, sentAt, receivedAt);
        r.lastOk = receivedAt;
        if (!alive) return;
        if ('teams' in body) {
          r.v = body.v;
          setData(body as T);
        }
        setStale(false);
      } catch {
        if (alive && Date.now() - r.lastOk > STALE_MS) setStale(true);
      }
      if (alive) timer = setTimeout(tick, ms);
    };
    void tick();
    // Une requête qui ne revient jamais ne passe pas par l'erreur : on surveille aussi l'âge de la dernière réponse.
    const watch = setInterval(() => {
      if (alive && Date.now() - ref.current.lastOk > STALE_MS) setStale(true);
    }, 2000);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(watch);
    };
  }, [url, ms, fullEvery]);

  return { data, stale };
}

/** Fait rafraîchir le composant à intervalle régulier et renvoie l'heure du serveur. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    const t = setInterval(() => setNow(clock.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
