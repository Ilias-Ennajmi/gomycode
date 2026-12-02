import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from '@/core/token';

const SECRET = 'x'.repeat(40);

describe('jeton de session', () => {
  it('un jeton signé est reconnu pour son rôle', () => {
    const t = signToken('referee', 2000, SECRET);
    expect(verifyToken(t, 'referee', SECRET, 1000)).toBe(true);
    expect(verifyToken(t, 'admin', SECRET, 1000)).toBe(false);
  });
  it('un jeton expiré est refusé', () => {
    expect(verifyToken(signToken('admin', 2000, SECRET), 'admin', SECRET, 2000)).toBe(false);
  });
  it('un jeton modifié est refusé', () => {
    const t = signToken('admin', 2000, SECRET);
    expect(verifyToken(t.replace('2000', '9000'), 'admin', SECRET, 1000)).toBe(false);
    expect(verifyToken(`${t.slice(0, -2)}xx`, 'admin', SECRET, 1000)).toBe(false);
    expect(verifyToken(signToken('admin', 2000, 'y'.repeat(40)), 'admin', SECRET, 1000)).toBe(false);
  });
  it('du bruit est refusé', () => {
    for (const raw of ['', 'abc', '.', '12.', undefined]) expect(verifyToken(raw, 'admin', SECRET, 1000)).toBe(false);
  });
});
