import { describe, expect, it } from 'vitest';
import { nextWidget } from '@/core/rotation';
import type { ScreenState, WidgetKey } from '@/core/types';

const screen = (on: WidgetKey[]): ScreenState => ({
  widgets: (['topRunners', 'records', 'combined', 'hourly', 'spotlight', 'media'] as WidgetKey[]).map((key) => ({ key, on: on.includes(key), seconds: 12 })),
  forced: null, banner: null, podiumAt: null,
});

describe('rotation des encarts', () => {
  it('passe au suivant activé, puis revient au début', () => {
    const s = screen(['topRunners', 'combined', 'spotlight']);
    expect(nextWidget(s, null, true)).toBe('topRunners');
    expect(nextWidget(s, 'topRunners', true)).toBe('combined');
    expect(nextWidget(s, 'combined', true)).toBe('spotlight');
    expect(nextWidget(s, 'spotlight', true)).toBe('topRunners');
  });
  it("saute « médias » quand il n'y en a pas", () => {
    const s = screen(['records', 'media']);
    expect(nextWidget(s, 'records', false)).toBe('records');
    expect(nextWidget(s, 'records', true)).toBe('media');
  });
  it('rien si tout est éteint', () => {
    expect(nextWidget(screen([]), null, true)).toBeNull();
    expect(nextWidget(screen(['media']), null, false)).toBeNull();
  });
  it("repart du début si l'encart courant vient d'être éteint", () => {
    expect(nextWidget(screen(['records', 'hourly']), 'combined', true)).toBe('hourly');
  });
});
