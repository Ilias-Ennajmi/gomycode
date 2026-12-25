import { describe, expect, it } from 'vitest';
import { ROUTES, comparison } from '@/core/routes';

describe('comparaison de distance', () => {
  it('prend le plus long trajet qui tient dans la distance', () => {
    const casaMarrakech = ROUTES.find((r) => r.from === 'Casablanca' && r.to === 'Marrakech')!;
    const c = comparison(casaMarrakech.km * 100 + 50);
    expect(c).toMatchObject({ from: 'Casablanca', to: 'Marrakech' });
  });
  it('rien en dessous du plus court trajet', () => {
    expect(comparison(100)).toBeNull();
  });
  it('au-delà du plus long, garde le plus long', () => {
    const longest = [...ROUTES].sort((a, b) => b.km - a.km)[0];
    expect(comparison(9_999_900)).toMatchObject({ from: longest.from, to: longest.to });
  });
  it('la table est assez fournie et sans doublon de distance', () => {
    expect(ROUTES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(ROUTES.map((r) => r.km)).size).toBe(ROUTES.length);
  });
});
