import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/core/defaults';
import { EVENT_OFFSET_MIN, epochToWall, formatClock, offsetLabel, wallToEpoch } from '@/core/time';

describe('heure de la course', () => {
  it('le Maroc est à GMT depuis le 20 septembre 2026 : 8 h à Casablanca = 8 h UTC', () => {
    expect(EVENT_OFFSET_MIN).toBe(0);
    expect(wallToEpoch('2026-12-19', '08:00')).toBe(Date.UTC(2026, 11, 19, 8, 0));
    expect(DEFAULT_SETTINGS.startAt).toBe(Date.UTC(2026, 11, 19, 8, 0));
    expect(DEFAULT_SETTINGS.endAt).toBe(Date.UTC(2026, 11, 19, 20, 0));
  });
  it('aller-retour', () => {
    const e = wallToEpoch('2026-12-19', '20:00') as number;
    expect(epochToWall(e)).toEqual({ date: '2026-12-19', time: '20:00' });
    expect(formatClock(e + 5000)).toBe('20:00:05');
  });
  it('avec un autre décalage', () => {
    expect(wallToEpoch('2026-07-01', '12:00', 60)).toBe(Date.UTC(2026, 6, 1, 11));
    expect(epochToWall(Date.UTC(2026, 6, 1, 23, 30), 60)).toEqual({ date: '2026-07-02', time: '00:30' });
    expect(offsetLabel(0)).toBe('UTC+0');
    expect(offsetLabel(60)).toBe('UTC+1');
    expect(offsetLabel(-210)).toBe('UTC-3:30');
  });
  it('refuse une saisie invalide', () => {
    expect(wallToEpoch('19/12/2026', '08:00')).toBeNull();
    expect(wallToEpoch('2026-12-19', '8h')).toBeNull();
    expect(wallToEpoch('2026-12-19', '25:00')).toBeNull();
    expect(wallToEpoch('2026-02-31', '08:00')).toBeNull();
  });
});
