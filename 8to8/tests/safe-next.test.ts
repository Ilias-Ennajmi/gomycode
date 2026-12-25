import { describe, expect, it } from 'vitest';
import { safeNext } from '../src/core/session';

describe('safeNext', () => {
  it('accepts organiser pages', () => {
    expect(safeNext('/admin/telecommande')).toBe('/admin/telecommande');
    expect(safeNext('/dashboard')).toBe('/dashboard');
    expect(safeNext('/admin/jour-j')).toBe('/admin/jour-j');
  });
  it('refuses anything else', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/admin/../x', '/arbitre', '/admin/login', '/admin?x=1', '/admin/x//y', null, undefined, 3]) expect(safeNext(bad)).toBeNull();
  });
});
