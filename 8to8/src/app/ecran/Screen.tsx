'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useNow } from '@/client/usePoll';
import { fr } from '@/core/fr';
import type { PublicSnapshot } from '@/core/snapshot';
import { Classement } from './Classement';
import { Countdown } from './Countdown';
import { DayRuler } from './DayRuler';
import { Header } from './Header';
import './ecran.css';

const W = 1920;
const H = 1080;

/** Scène fixe de 1920 × 1080, mise à l'échelle de l'écran quel qu'il soit. */
function useStageScale() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fit = () => {
      const k = Math.min(window.innerWidth / W, window.innerHeight / H);
      if (ref.current) ref.current.style.transform = `translate(-50%, -50%) scale(${k})`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return ref;
}

export function Screen({ snapshot, stale, aside, overlay }: {
  snapshot: PublicSnapshot | null; stale: boolean; aside?: ReactNode; overlay?: ReactNode;
}) {
  const stage = useStageScale();
  const now = useNow(250);
  const finalHour = snapshot !== null && snapshot.startedAt !== null && snapshot.settings.endAt - now <= 3_600_000 && now < snapshot.settings.endAt;

  return (
    <div className="ecran" data-final-hour={finalHour} data-stale={stale}>
      <div className="stage" ref={stage}>
        <Header brand={snapshot?.settings.brand ?? null} />
        {snapshot && (
          <>
            <main className="stage-main">
              <Classement snapshot={snapshot} now={now} />
              <aside className="stage-aside">
                <Countdown snapshot={snapshot} now={now} />
                <div className="aside-slot">{aside}</div>
              </aside>
            </main>
            <DayRuler snapshot={snapshot} now={now} />
          </>
        )}
        {overlay}
        {!snapshot && <p className="stage-boot">{stale ? fr.screen.reconnecting : fr.screen.connecting}</p>}
        {snapshot && stale && <p className="stale-banner" role="status">{fr.screen.reconnecting}</p>}
      </div>
    </div>
  );
}
