import { fr } from '@/core/fr';
import type { PublicSnapshot } from '@/core/snapshot';

const two = (n: number) => String(n).padStart(2, '0');

export function Countdown({ snapshot, now }: { snapshot: PublicSnapshot; now: number }) {
  const { startAt, endAt } = snapshot.settings;
  const before = snapshot.startedAt === null;
  const over = snapshot.status === 'finished' || now >= endAt;
  const ms = Math.max(0, (before ? startAt : endAt) - now);
  const s = Math.floor(ms / 1000);
  const label = over ? fr.screen.finished : snapshot.globalPaused ? fr.screen.paused : before ? (ms > 0 ? fr.screen.startsIn : fr.screen.waiting) : fr.screen.remaining;

  return (
    <section className="count" data-state={over ? 'over' : snapshot.globalPaused ? 'paused' : before ? 'before' : 'live'}>
      <p className="count-label">{label}</p>
      <p className="count-digits num" aria-live="off">
        <span>{two(Math.floor(s / 3600))}</span>
        <i>:</i>
        <span>{two(Math.floor((s % 3600) / 60))}</span>
        <i>:</i>
        <span>{two(s % 60)}</span>
      </p>
    </section>
  );
}
