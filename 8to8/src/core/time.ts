/**
 * Heure de la course. Le Maroc est repassé à GMT de façon permanente le 20 septembre 2026 :
 * le 19 décembre 2026, l'heure de Casablanca est l'heure UTC. Le décalage est écrit ici en clair
 * plutôt que demandé à la machine, dont la table des fuseaux peut être ancienne.
 */
export const EVENT_OFFSET_MIN = 0;

const two = (n: number) => String(n).padStart(2, '0');

/** "2026-12-19" + "08:00" à l'heure de la course -> millisecondes depuis 1970, ou `null`. */
export function wallToEpoch(date: string, time: string, offsetMin: number = EVENT_OFFSET_MIN): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
  const wall = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  // Date.UTC accepte le 31 février et le décale : on refuse toute date qui ne se relit pas à l'identique.
  if (Number.isNaN(wall) || new Date(wall).toISOString().slice(0, 10) !== date) return null;
  return wall - offsetMin * 60_000;
}

/** Inverse de `wallToEpoch`, pour remplir les champs date et heure. */
export function epochToWall(epoch: number, offsetMin: number = EVENT_OFFSET_MIN): { date: string; time: string } {
  const iso = new Date(epoch + offsetMin * 60_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** "20:00:05" à l'heure de la course. */
export function formatClock(epoch: number, offsetMin: number = EVENT_OFFSET_MIN): string {
  return new Date(epoch + offsetMin * 60_000).toISOString().slice(11, 19);
}

/** Heure de 0 à 23 à l'heure de la course. */
export function hourOf(epoch: number, offsetMin: number = EVENT_OFFSET_MIN): number {
  return new Date(epoch + offsetMin * 60_000).getUTCHours();
}

/** Date en toutes lettres : « 19 décembre 2026 ». */
export function formatLongDate(epoch: number, offsetMin: number = EVENT_OFFSET_MIN): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', dateStyle: 'long' }).format(epoch + offsetMin * 60_000);
}

export function offsetLabel(offsetMin: number = EVENT_OFFSET_MIN): string {
  const abs = Math.abs(offsetMin);
  const m = abs % 60;
  return `UTC${offsetMin < 0 ? '-' : '+'}${Math.floor(abs / 60)}${m ? `:${two(m)}` : ''}`;
}

/** Remplace l'heure d'un instant par "HH:MM" ou "HH:MM:SS", le même jour à l'heure de la course. */
export function withClockTime(epoch: number, time: string, offsetMin: number = EVENT_OFFSET_MIN): number | null {
  const t = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!t || Number(t[1]) > 23 || Number(t[2]) > 59 || Number(t[3] ?? 0) > 59) return null;
  const day = Math.floor((epoch + offsetMin * 60_000) / 86_400_000) * 86_400_000;
  return day + (Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3] ?? 0)) * 1000 - offsetMin * 60_000;
}
