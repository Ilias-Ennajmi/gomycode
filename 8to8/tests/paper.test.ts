import { describe, expect, it } from 'vitest';
import { columns, paperSlots } from '@/core/paper';
import { HOUR, MIN, T0 } from './helpers';

describe('paperSlots', () => {
  it('donne un tour toutes les 15 minutes, départ et fin compris', () => {
    const s = paperSlots(T0, T0 + 12 * HOUR, 15);
    expect(s).toHaveLength(49);
    expect(s[0]).toBe(T0);
    expect(s[1]).toBe(T0 + 15 * MIN);
    expect(s.at(-1)).toBe(T0 + 12 * HOUR);
  });
  it("garde l'heure de fin même si elle ne tombe pas sur un tour", () => {
    expect(paperSlots(T0, T0 + 50 * MIN, 20)).toEqual([T0, T0 + 20 * MIN, T0 + 40 * MIN, T0 + 50 * MIN]);
  });
});

describe('columns', () => {
  it('répartit en colonnes égales, la première plus longue', () => {
    expect(columns([1, 2, 3, 4, 5], 2)).toEqual([[1, 2, 3], [4, 5]]);
  });
});
