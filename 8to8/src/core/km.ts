/** "12,45" ou "12.4" -> décamètres (1245, 1240). `null` si ce n'est pas une distance valable. */
export function parseKm(input: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

export function formatKm(dam: number): string {
  const abs = Math.abs(Math.round(dam));
  return `${dam < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

const two = (n: number) => String(n).padStart(2, '0');

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const rest = `${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
  return h > 0 ? `${h}:${rest}` : rest;
}

/** Durée courte en mots : « 4 s », « 3 min 12 s », « 1 h 05 ». */
export function formatMinSec(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)} min ${two(s % 60)} s` : `${s / 60} min`;
  return `${Math.floor(s / 3600)} h ${two(Math.floor((s % 3600) / 60))}`;
}

export function formatPace(dam: number, ms: number): string {
  if (dam <= 0 || ms <= 0) return '—';
  const secPerKm = Math.round(ms / 1000 / (dam / 100));
  return `${Math.floor(secPerKm / 60)}:${two(secPerKm % 60)} /km`;
}

/** Millisecondes par kilomètre, ou `null`. */
export function paceMsPerKm(dam: number, ms: number): number | null {
  return dam > 0 && ms > 0 ? ms / (dam / 100) : null;
}

/** Durée en heures et minutes, sans les secondes : « 1 h 17 », « 52 min ». */
export function formatHm(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} h ${String(min % 60).padStart(2, '0')}` : `${min} min`;
}

/** « 25 min », « 1 h 05 » : une durée lisible d'un coup d'œil, arrondie à la minute. */
export function formatMinutes(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${two(m % 60)}`;
}
