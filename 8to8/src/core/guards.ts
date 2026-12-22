import type { TeamRace } from './race';
import type { Settings } from './types';

export type ReadingCheck = 'ok' | 'lower' | 'speed' | 'jump';

/** Contrôle d'un chiffre avant de l'enregistrer. Tout sauf `ok` demande une confirmation à l'arbitre. */
export function checkReading(prev: TeamRace, dam: number, at: number, settings: Settings): ReadingCheck {
  if (prev.lastDam === null || prev.lastReadingAt === null) return 'ok';
  if (dam < prev.lastDam) return 'lower';
  const gain = dam - prev.lastDam;
  if (gain > settings.maxJumpDam) return 'jump';
  const hours = (at - prev.lastReadingAt) / 3_600_000;
  if (gain >= 30 && (hours <= 0 || gain / 100 / hours > settings.maxSpeedKmh)) return 'speed';
  return 'ok';
}
