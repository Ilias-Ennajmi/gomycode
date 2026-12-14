import { describe, expect, it } from 'vitest';
import { CALL_LEAD_MS, CALL_WINDOW_MS, callPhase, callsBetween, stampFor } from '@/core/rounds';
import { HOUR, MIN, T0, settings } from './helpers';

const S = { ...settings, roundMin: 15 };

describe('appels synchronisés', () => {
  it('un appel par tour, le dernier à l’heure de fin', () => {
    const calls = callsBetween(S, T0, T0 + 12 * HOUR);
    expect(calls[0].at).toBe(T0 + 15 * MIN);
    expect(calls.at(-1)?.at).toBe(T0 + 12 * HOUR);
    expect(calls).toHaveLength(48);
  });

  it('ajoute l’appel lancé à la main, avec son message', () => {
    const s = { ...S, call: { at: T0 + 20 * MIN, text: 'Pause dans 5 min' } };
    expect(callsBetween(s, T0, T0 + 31 * MIN).map((c) => [c.at, c.manual, c.text])).toEqual([
      [T0 + 15 * MIN, false, ''], [T0 + 20 * MIN, true, 'Pause dans 5 min'], [T0 + 30 * MIN, false, ''],
    ]);
  });

  it('un appel à la main tout près d’un tour ne fait qu’un appel', () => {
    const s = { ...S, call: { at: T0 + 15 * MIN + 5_000, text: 'x' } };
    expect(callsBetween(s, T0, T0 + 16 * MIN)).toHaveLength(1);
  });

  it('quinze secondes de préparation, puis dix secondes pour valider, puis en retard', () => {
    const at = T0 + 15 * MIN;
    expect(CALL_LEAD_MS).toBe(15_000);
    expect(CALL_WINDOW_MS).toBe(10_000);
    expect(callPhase(S, T0, T0, at - CALL_LEAD_MS - 1000)).toBeNull();
    expect(callPhase(S, T0, T0, at - 12_000)).toMatchObject({ phase: 'soon', leftMs: 12_000 });
    expect(callPhase(S, T0, T0, at + 4_000)).toMatchObject({ phase: 'now', leftMs: 6_000 });
    expect(callPhase(S, T0, T0, at + 11_000)).toMatchObject({ phase: 'late' });
  });

  it('un arbitre de deux tapis a dix secondes par tapis', () => {
    const at = T0 + 15 * MIN;
    expect(callPhase(S, T0, T0, at + 15_000, 2 * CALL_WINDOW_MS)).toMatchObject({ phase: 'now', leftMs: 5_000 });
    expect(callPhase(S, T0, T0, at + 21_000, 2 * CALL_WINDOW_MS)).toMatchObject({ phase: 'late' });
  });

  it('plus rien à faire une fois le chiffre donné', () => {
    const at = T0 + 15 * MIN;
    expect(callPhase(S, T0, at, at + 10_000)).toBeNull();
    expect(callPhase(S, T0, at, at + 5 * MIN)).toBeNull();
  });

  it('rien avant le départ', () => {
    expect(callPhase(S, null, null, T0 + 15 * MIN)).toBeNull();
  });

  it('un chiffre saisi dans les dix secondes est daté du bip, après il est daté de sa saisie', () => {
    const at = T0 + 15 * MIN;
    expect(stampFor(callPhase(S, T0, T0, at + 8_000), at + 8_000)).toBe(at);
    expect(stampFor(callPhase(S, T0, T0, at + 50_000), at + 50_000)).toBe(at + 50_000);
  });
});
