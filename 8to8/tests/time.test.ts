import { describe, expect, it } from 'vitest';
import { epochToWall, wallToEpoch } from '@/core/time';

describe('heure locale', () => {
  it('aller-retour dans le fuseau de la course', () => {
    const e = wallToEpoch('2026-12-19', '08:00') as number;
    expect(epochToWall(e)).toEqual({ date: '2026-12-19', time: '08:00' });
    expect((wallToEpoch('2026-12-19', '20:00') as number) - e).toBe(12 * 3_600_000);
  });
  it('fuseaux à décalage connu', () => {
    expect(wallToEpoch('2026-07-01', '12:00', 'UTC')).toBe(Date.UTC(2026, 6, 1, 12));
    expect(wallToEpoch('2026-07-01', '12:00', 'Asia/Tokyo')).toBe(Date.UTC(2026, 6, 1, 3));
    expect(wallToEpoch('2026-01-15', '09:30', 'America/New_York')).toBe(Date.UTC(2026, 0, 15, 14, 30));
  });
  it('refuse une saisie invalide', () => {
    expect(wallToEpoch('19/12/2026', '08:00')).toBeNull();
    expect(wallToEpoch('2026-12-19', '8h')).toBeNull();
    expect(wallToEpoch('2026-12-19', '25:00')).toBeNull();
  });
});
