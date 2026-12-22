'use client';

import { useNow, usePoll } from '@/client/usePoll';
import type { PublicSnapshot } from '@/core/snapshot';
import { Arrivals, Awaiting, Banner, FinalCountdown, FullMedia, Moments, Podium } from './Overlays';
import { Rotator } from './Rotator';
import { Screen } from './Screen';

export function ScreenLive() {
  const { data, stale } = usePoll<PublicSnapshot>('/api/state', 1500);
  const now = useNow(250);
  return (
    <Screen
      snapshot={data} stale={stale}
      aside={data && <Rotator snapshot={data} />}
      overlay={data && (
        <>
          <Banner snapshot={data} now={now} />
          <Arrivals snapshot={data} />
          <Moments snapshot={data} />
          <FullMedia snapshot={data} />
          <FinalCountdown snapshot={data} now={now} />
          <Awaiting snapshot={data} now={now} />
          <Podium snapshot={data} now={now} />
        </>
      )}
    />
  );
}
