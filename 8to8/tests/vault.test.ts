import { describe, expect, it } from 'vitest';
import { openSeal, seal } from '@/core/vault';

const KEY = 'k'.repeat(40);

describe('coffre : copies chiffrées des codes', () => {
  it('se rouvre avec la même clé', () => {
    expect(openSeal(seal('123456', KEY), KEY)).toBe('123456');
    expect(openSeal(seal('mot de passe é', KEY), KEY)).toBe('mot de passe é');
  });
  it('le texte clair ne se lit pas dans la copie, et deux copies diffèrent', () => {
    const a = seal('123456', KEY);
    expect(a).not.toContain('123456');
    expect(seal('123456', KEY)).not.toBe(a);
  });
  it('autre clé, copie abîmée ou absente : null', () => {
    const a = seal('123456', KEY);
    expect(openSeal(a, 'z'.repeat(40))).toBeNull();
    expect(openSeal(`${a.slice(0, -3)}AAA`, KEY)).toBeNull();
    expect(openSeal('n importe quoi', KEY)).toBeNull();
    expect(openSeal(undefined, KEY)).toBeNull();
    expect(openSeal(null, KEY)).toBeNull();
  });
});
