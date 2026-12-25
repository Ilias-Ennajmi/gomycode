'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { formatDuration } from '@/core/km';

/** Grande horloge qui défile chaque seconde jusqu'à `to` (ms epoch), figée quand `frozen`. */
export function Countdown({ to, frozen }: { to: number; frozen?: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  const router = useRouter();
  const done = useRef(false);
  // À zéro (départ prévu ou 20 h), la page passe tout de suite à l'étape suivante.
  useEffect(() => {
    if (!frozen && now !== null && now >= to && !done.current) {
      done.current = true;
      router.refresh();
    }
  }, [now, to, frozen, router]);
  useEffect(() => {
    setNow(Date.now());
    if (frozen) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [frozen]);
  return <strong className="num course-clock">{now === null ? '··:··:··' : formatDuration(Math.max(0, to - now))}</strong>;
}
