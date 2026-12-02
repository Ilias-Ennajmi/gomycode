export const EVENT_TZ = 'Africa/Casablanca';

/** Décalage du fuseau à un instant donné, en millisecondes (heure locale − UTC). */
function offsetAt(epoch: number, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(epoch).map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(epoch / 1000) * 1000;
}

/** "2026-12-19" + "08:00" dans le fuseau de l'événement -> millisecondes depuis 1970, ou `null`. */
export function wallToEpoch(date: string, time: string, tz: string = EVENT_TZ): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const wall = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  if (Number.isNaN(wall) || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
  let epoch = wall - offsetAt(wall, tz);
  epoch = wall - offsetAt(epoch, tz);
  return epoch;
}

/** Inverse de `wallToEpoch`, pour remplir les champs date et heure. */
export function epochToWall(epoch: number, tz: string = EVENT_TZ): { date: string; time: string } {
  const iso = new Date(epoch + offsetAt(epoch, tz)).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export function formatClock(epoch: number, tz: string = EVENT_TZ): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(epoch);
}
