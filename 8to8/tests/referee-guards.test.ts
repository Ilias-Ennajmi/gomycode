import { describe, expect, it } from 'vitest';
import { checkReading } from '@/core/guards';
import type { TeamRace } from '@/core/race';
import { MIN, T0, settings } from './helpers';

const prev = (lastDam: number | null): TeamRace => ({
  teamId: 'A', totalDam: 0, adjustDam: 0, lastDam, lastReadingAt: lastDam === null ? null : T0, currentRunnerId: 'r1', currentSince: T0,
  paused: false, pausedMs: 0, stints: [], anomalies: [],
});

describe('contrôle avant enregistrement', () => {
  it('premier relevé : toujours bon', () => expect(checkReading(prev(null), 4200, T0, settings)).toBe('ok'));
  it('chiffre plus bas', () => expect(checkReading(prev(1000), 990, T0 + 10 * MIN, settings)).toBe('lower'));
  it('même chiffre', () => expect(checkReading(prev(1000), 1000, T0 + 10 * MIN, settings)).toBe('ok'));
  it('allure normale', () => expect(checkReading(prev(1000), 1150, T0 + 10 * MIN, settings)).toBe('ok'));
  it('trop rapide', () => expect(checkReading(prev(1000), 2000, T0 + 10 * MIN, settings)).toBe('speed'));
  it('saut trop grand', () => expect(checkReading(prev(1000), 2600, T0 + 6 * 60 * MIN, settings)).toBe('jump'));
  it("petit écart juste après un relevé : pas d'alerte", () => expect(checkReading(prev(1000), 1005, T0 + 4000, settings)).toBe('ok'));
});
