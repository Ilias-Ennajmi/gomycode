import { describe, expect, it } from 'vitest';
import { formatDuration, formatKm, formatPace, parseKm } from '@/core/km';

describe('parseKm', () => {
  it('accepte la virgule française', () => expect(parseKm('12,45')).toBe(1245));
  it('accepte le point et les espaces autour', () => expect(parseKm(' 12.4 ')).toBe(1240));
  it('accepte un entier', () => expect(parseKm('7')).toBe(700));
  it('refuse le vide', () => expect(parseKm('')).toBeNull());
  it('refuse du texte', () => expect(parseKm('abc')).toBeNull());
  it('refuse un négatif', () => expect(parseKm('-3')).toBeNull());
  it('refuse plus de deux décimales', () => expect(parseKm('12.456')).toBeNull());
  it('refuse au-delà de 999,99', () => expect(parseKm('1000')).toBeNull());
  it('ne perd rien en flottant', () => expect(parseKm('0,29')).toBe(29));
});

describe('affichage', () => {
  it('km', () => {
    expect(formatKm(1245)).toBe('12,45');
    expect(formatKm(700)).toBe('7,00');
    expect(formatKm(-250)).toBe('-2,50');
  });
  it('durée', () => {
    expect(formatDuration(3_723_000)).toBe('1:02:03');
    expect(formatDuration(123_000)).toBe('02:03');
    expect(formatDuration(-5)).toBe('00:00');
  });
  it('allure', () => {
    expect(formatPace(1000, 3_000_000)).toBe('5:00 /km');
    expect(formatPace(0, 5000)).toBe('—');
    expect(formatPace(500, 0)).toBe('—');
  });
});

describe('formatMinutes', () => {
  it('arrondit à la minute et passe aux heures après 59 min', async () => {
    const { formatMinutes } = await import('@/core/km');
    expect(formatMinutes(0)).toBe('0 min');
    expect(formatMinutes(25 * 60_000 + 20_000)).toBe('25 min');
    expect(formatMinutes(65 * 60_000)).toBe('1 h 05');
    expect(formatMinutes(-5)).toBe('0 min');
  });
});
