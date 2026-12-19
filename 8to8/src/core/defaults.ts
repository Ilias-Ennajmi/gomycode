import { wallToEpoch } from './time';
import type { Settings, WidgetKey } from './types';

const WIDGETS: WidgetKey[] = ['topRunners', 'hourRace', 'records', 'combined', 'hourly', 'spotlight', 'media', 'qr'];

/** Samedi 19 décembre 2026, 8 h – 20 h à Casablanca. */
export const DEFAULT_SETTINGS: Settings = {
  name: '8 to 8',
  startAt: wallToEpoch('2026-12-19', '08:00') as number,
  endAt: wallToEpoch('2026-12-19', '20:00') as number,
  minTeamSize: 6,
  maxTeamSize: 8,
  maxSpeedKmh: 25,
  maxJumpDam: 1500,
  milestoneDam: 2500,
  balance: { minRunMin: 60, warnBeforeMin: 120, notRunAfterMin: 240, minStintMin: 5 },
  roundMin: 15,
  autoPublishMin: 5,
  proof: 'asked',
  brand: { asicsId: null, planetId: null },
  rehearsal: false,
  realTimes: null,
  epoch: 0,
  screen: { widgets: WIDGETS.map((key) => ({ key, on: true, seconds: 12 })), forced: null, banner: null, podiumAt: null },
};

/** Complète des réglages enregistrés (peut-être anciens ou partiels) avec les valeurs par défaut. */
export function withDefaults(stored: Partial<Settings> | null | undefined): Settings {
  const s = stored ?? {};
  const known = new Map((s.screen?.widgets ?? []).map((w) => [w.key, w]));
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    balance: {
      minRunMin: s.balance?.minRunMin ?? DEFAULT_SETTINGS.balance.minRunMin,
      warnBeforeMin: s.balance?.warnBeforeMin ?? DEFAULT_SETTINGS.balance.warnBeforeMin,
      notRunAfterMin: s.balance?.notRunAfterMin ?? DEFAULT_SETTINGS.balance.notRunAfterMin,
      minStintMin: s.balance?.minStintMin ?? DEFAULT_SETTINGS.balance.minStintMin,
    },
    brand: { ...DEFAULT_SETTINGS.brand, ...s.brand },
    screen: {
      ...DEFAULT_SETTINGS.screen,
      ...s.screen,
      widgets: DEFAULT_SETTINGS.screen.widgets.map((w) => known.get(w.key) ?? w),
    },
  };
}
