import { describe, expect, it } from 'vitest';
import { publicUrl } from '@/core/origin';

const h = (o: Record<string, string>) => new Headers(o);

describe('adresse publique', () => {
  it('derrière Vercel : https et le nom de domaine transmis', () => {
    expect(publicUrl(h({ host: 'interne:3000', 'x-forwarded-host': '8to8.example.com', 'x-forwarded-proto': 'https' }), '/suivi')).toBe('https://8to8.example.com/suivi');
  });
  it('en local : http', () => {
    expect(publicUrl(h({ host: 'localhost:3111' }), '/suivi')).toBe('http://localhost:3111/suivi');
  });
  it("un en-tête d'hôte farfelu est refusé", () => {
    expect(publicUrl(h({ host: 'evil.com/"><script>' }), '/suivi')).toBeNull();
    expect(publicUrl(h({}), '/suivi')).toBeNull();
  });
});
