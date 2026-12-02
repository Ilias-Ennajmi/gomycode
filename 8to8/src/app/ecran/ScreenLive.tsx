'use client';

import { usePoll } from '@/client/usePoll';
import type { PublicSnapshot } from '@/core/snapshot';
import { Screen } from './Screen';

export function ScreenLive() {
  const { data, stale } = usePoll<PublicSnapshot>('/api/state', 1500);
  return <Screen snapshot={data} stale={stale} />;
}
