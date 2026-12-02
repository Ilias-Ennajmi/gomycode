'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Redemande la page au serveur à intervalle régulier, sans perdre le défilement. */
export function AutoRefresh({ ms }: { ms: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && router.refresh(), ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}
