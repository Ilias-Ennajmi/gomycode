import { describe, expect, it } from 'vitest';
import { LOOP_MS, PODIUM_MS, WINNER_MS, podiumAtFor, podiumPhase, podiumStep, STEP_MS } from '@/core/podium';

describe('cérémonie : podium, vainqueur, classement', () => {
  const at = 1_000_000;
  it('rien tant que le podium n’est pas lancé', () => {
    expect(podiumPhase(null, at)).toBeNull();
  });
  it('enchaîne podium, puis vainqueur, puis classement', () => {
    expect(podiumPhase(at, at - 500)).toBe('podium');
    expect(podiumPhase(at, at + PODIUM_MS - 1)).toBe('podium');
    expect(podiumPhase(at, at + PODIUM_MS)).toBe('winner');
    expect(podiumPhase(at, at + PODIUM_MS + WINNER_MS - 1)).toBe('winner');
    expect(podiumPhase(at, at + PODIUM_MS + WINNER_MS)).toBe('ranking');
    expect(podiumPhase(at, at + LOOP_MS - 1)).toBe('ranking');
  });
  it('révèle le troisième, le deuxième, puis le vainqueur', () => {
    expect(podiumStep(at, at - 500)).toBe(0);
    expect(podiumStep(at, at)).toBe(1);
    expect(podiumStep(at, at + STEP_MS)).toBe(2);
    expect(podiumStep(at, at + 2 * STEP_MS)).toBe(3);
    expect(podiumStep(at, at + 20 * STEP_MS)).toBe(3);
  });
  it('reprend en boucle, podium déjà complet', () => {
    expect(podiumPhase(at, at + LOOP_MS)).toBe('podium');
    expect(podiumStep(at, at + LOOP_MS)).toBe(3);
    expect(podiumPhase(at, at + LOOP_MS + PODIUM_MS)).toBe('winner');
    expect(podiumPhase(at, at + 2 * LOOP_MS - 1)).toBe('ranking');
    expect(podiumPhase(at, at + 7 * LOOP_MS + 5)).toBe('podium');
  });
  it('saute à un visuel choisi', () => {
    const now = 5_000_000;
    expect(podiumPhase(podiumAtFor('podium', now), now + 1500)).toBe('podium');
    expect(podiumStep(podiumAtFor('podium', now), now + 1500)).toBe(1);
    expect(podiumPhase(podiumAtFor('winner', now), now)).toBe('winner');
    expect(podiumPhase(podiumAtFor('winner', now), now + WINNER_MS - 1)).toBe('winner');
    expect(podiumPhase(podiumAtFor('ranking', now), now)).toBe('ranking');
  });
});
