import type { PublicSnapshot } from '@/core/snapshot';
import { EVENT_TZ } from '@/core/time';

const HOUR_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: EVENT_TZ, hour: 'numeric', hourCycle: 'h23' });
/** Heure affichée sur une horloge murale à Casablanca, de 0 à 23. */
const hourOf = (t: number) => Number(HOUR_FMT.formatToParts(t).find((p) => p.type === 'hour')?.value ?? 0);
/** 20 h se lit « 8 » aux deux bouts de la règle : c'est le nom de la course. */
const label = (h: number, edge: boolean) => (edge && h > 12 ? h - 12 : h);

/** La journée de course en une règle : de 8 à 8, une graduation par heure, remplie jusqu'à maintenant. */
export function DayRuler({ snapshot, now }: { snapshot: PublicSnapshot; now: number }) {
  const { startAt, endAt } = snapshot.settings;
  const from = snapshot.startedAt ?? startAt;
  const span = Math.max(1, endAt - from);
  const done = snapshot.startedAt === null ? 0 : Math.min(1, Math.max(0, (now - from) / span));
  const hours = Math.max(1, Math.round(span / 3_600_000));
  const ticks = Array.from({ length: hours + 1 }, (_, i) => i);

  return (
    <footer className="ruler" aria-hidden>
      <div className="ruler-track">
        <div className="ruler-fill" style={{ transform: `scaleX(${done})` }} />
        {ticks.map((i) => (
          <span key={i} className="ruler-tick" data-edge={i === 0 || i === hours} data-past={i / hours <= done} style={{ left: `${(i / hours) * 100}%` }}>
            <b className="num">{label(hourOf(from + i * 3_600_000), i === 0 || i === hours)}</b>
          </span>
        ))}
        {snapshot.startedAt !== null && done < 1 && <span className="ruler-now" style={{ left: `${done * 100}%` }} />}
      </div>
    </footer>
  );
}
