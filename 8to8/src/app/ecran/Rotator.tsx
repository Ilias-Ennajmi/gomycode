'use client';

import { useEffect, useRef, useState } from 'react';
import { nextWidget } from '@/core/rotation';
import type { PublicSnapshot } from '@/core/snapshot';
import type { WidgetKey } from '@/core/types';
import { Combined, Hourly, HourRace, MediaSlot, QrCard, Records, Spotlight, TopRunners } from './widgets/widgets';

/** Fait tourner les encarts à droite du classement, selon ce que la régie a choisi. */
export function Rotator({ snapshot }: { snapshot: PublicSnapshot }) {
  const { screen } = snapshot.settings;
  const hasMedia = snapshot.media.some((m) => m.kind !== 'video' && m.imageId);
  const [current, setCurrent] = useState<WidgetKey | null>(null);
  const [turn, setTurn] = useState(0);
  const latest = useRef({ screen, hasMedia });
  latest.current = { screen, hasMedia };

  const forced = screen.forced?.kind === 'widget' ? screen.forced.key : null;
  const shown = forced ?? current;
  const seconds = screen.widgets.find((w) => w.key === current)?.seconds ?? 12;
  const signature = screen.widgets.map((w) => `${w.key}${w.on ? 1 : 0}`).join('');

  useEffect(() => {
    if (forced) return;
    const advance = () => {
      setCurrent((c) => nextWidget(latest.current.screen, c, latest.current.hasMedia));
      setTurn((n) => n + 1);
    };
    // Rien d'affiché, ou l'encart courant vient d'être éteint : on passe tout de suite au suivant.
    const stillOn = current !== null && screen.widgets.some((w) => w.key === current && w.on);
    if (!stillOn) {
      advance();
      return;
    }
    const t = setTimeout(advance, Math.max(4, seconds) * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, seconds, forced, signature]);

  if (!shown) return null;
  return (
    <div className="rot" key={`${shown}-${forced ? 'f' : turn}`}>
      {shown === 'topRunners' && <TopRunners snapshot={snapshot} />}
      {shown === 'records' && <Records snapshot={snapshot} />}
      {shown === 'combined' && <Combined snapshot={snapshot} />}
      {shown === 'hourly' && <Hourly snapshot={snapshot} />}
      {shown === 'spotlight' && <Spotlight snapshot={snapshot} turn={Math.floor(turn / Math.max(1, screen.widgets.filter((w) => w.on).length))} />}
      {shown === 'qr' && <QrCard />}
      {shown === 'hourRace' && <HourRace snapshot={snapshot} />}
      {shown === 'media' && <MediaSlot media={snapshot.media} turn={Math.floor(turn / Math.max(1, screen.widgets.filter((w) => w.on).length))} />}
    </div>
  );
}
