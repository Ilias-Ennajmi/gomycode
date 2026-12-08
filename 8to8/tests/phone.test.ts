import { describe, expect, it } from 'vitest';
import { internationalDigits, phoneLinks, runnerPhoneFor } from '@/core/phone';
import type { RaceData, Referee } from '@/core/types';
import { runner, settings, team } from './helpers';

describe('internationalDigits', () => {
  it('ajoute 212 aux numéros marocains saisis à la locale', () => {
    expect(internationalDigits('06 12 34 56 78')).toBe('212612345678');
    expect(internationalDigits('0712-345-678')).toBe('212712345678');
    expect(internationalDigits('612345678')).toBe('212612345678');
  });
  it('garde les numéros déjà internationaux', () => {
    expect(internationalDigits('+212 6 12 34 56 78')).toBe('212612345678');
    expect(internationalDigits('0033 6 12 34 56 78')).toBe('33612345678');
    expect(internationalDigits('+33 6 12 34 56 78')).toBe('33612345678');
  });
  it('refuse ce qui ne ressemble pas à un numéro', () => {
    expect(internationalDigits('')).toBeNull();
    expect(internationalDigits('abc')).toBeNull();
    expect(internationalDigits('123')).toBeNull();
  });
});

describe('phoneLinks', () => {
  it('prépare un appel et un message WhatsApp déjà écrit', () => {
    expect(phoneLinks('0612345678', "C'est à toi !")).toEqual({
      tel: 'tel:+212612345678',
      whatsapp: 'https://wa.me/212612345678?text=C\'est%20%C3%A0%20toi%20!',
    });
    expect(phoneLinks('?', 'x')).toBeNull();
  });
});

describe('runnerPhoneFor', () => {
  const data = {
    settings, teams: [team('A', 0), team('B', 1)], runners: [runner('a1', 'A'), runner('b1', 'B'), { ...runner('a2', 'A'), phone: '' }],
    media: [], actions: [], referees: [], nudges: [], proofs: [], version: 1,
  } as RaceData;
  const ref = { id: 'ref', teamId: 'A' } as Referee;
  it("donne le numéro à l'arbitre du tapis et à l'organisateur, pas aux autres", () => {
    expect(runnerPhoneFor(data, { role: 'referee', referee: ref }, 'a1')).toEqual({ status: 200, phone: '0600000000' });
    expect(runnerPhoneFor(data, { role: 'referee', referee: ref }, 'b1').status).toBe(403);
    expect(runnerPhoneFor(data, { role: 'admin' }, 'b1').status).toBe(200);
    expect(runnerPhoneFor(data, null, 'a1').status).toBe(401);
    expect(runnerPhoneFor(data, { role: 'admin' }, 'a2').status).toBe(404);
    expect(runnerPhoneFor(data, { role: 'admin' }, 'zz').status).toBe(404);
  });
});
