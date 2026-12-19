import { describe, expect, it } from 'vitest';
import { fr } from '@/core/fr';
import { validateRunner, validateSettings, validateTeam } from '@/core/validate';
import { runner, settings } from './helpers';

const teamIn = { id: 'A', name: ' Atlas Runners ', color: '#FF5A36', treadmill: '3', captain: 'Yassine', logoId: null, sort: 0 };
const runnerIn = { id: 'r9', teamId: 'A', firstName: 'Salma', lastName: 'Tazi', bib: '12', phone: '', size: 'M', photoId: null, sort: 0 };

describe('équipe', () => {
  it('nettoie et accepte', () => {
    expect(validateTeam(teamIn)).toEqual({ id: 'A', name: 'Atlas Runners', color: '#ff5a36', treadmill: 3, captain: 'Yassine', logoId: null, sort: 0, archived: false });
  });
  it('refuse une couleur invalide', () => {
    for (const color of ['rouge', '#fff', '#12345g', '']) expect(validateTeam({ ...teamIn, color })).toEqual({ error: fr.admin.errColor });
  });
  it('refuse un nom vide ou trop long', () => {
    expect(validateTeam({ ...teamIn, name: '  ' })).toEqual({ error: fr.admin.errName });
    expect(validateTeam({ ...teamIn, name: 'x'.repeat(41) })).toEqual({ error: fr.admin.errName });
  });
  it('refuse un numéro de tapis hors limites', () => {
    for (const treadmill of ['0', 'abc', '2.5', '100']) expect(validateTeam({ ...teamIn, treadmill })).toEqual({ error: fr.admin.errTreadmill });
  });
});

describe('coureur', () => {
  const others = (n: number) => Array.from({ length: n }, (_, i) => ({ ...runner(`r${i}`, 'A'), bib: String(100 + i) }));

  it('accepte le huitième', () => {
    expect(validateRunner(runnerIn, others(7), settings)).toMatchObject({ firstName: 'Salma', bib: '12', archived: false });
  });
  it('refuse le neuvième', () => {
    expect(validateRunner(runnerIn, others(8), settings)).toEqual({ error: fr.admin.errTeamFull(8) });
  });
  it("modifier un coureur d'une équipe complète reste possible", () => {
    const all = others(8);
    expect(validateRunner({ ...runnerIn, id: 'r0', bib: '100' }, all, settings)).toMatchObject({ id: 'r0' });
  });
  it('un coureur archivé ne compte pas dans la limite', () => {
    const all = others(8).map((r, i) => (i === 0 ? { ...r, archived: true } : r));
    expect(validateRunner(runnerIn, all, settings)).toMatchObject({ id: 'r9' });
  });
  it('refuse un dossard déjà pris, même dans une autre équipe', () => {
    const taken = [{ ...runner('x1', 'B'), bib: '12' }];
    expect(validateRunner(runnerIn, taken, settings)).toEqual({ error: fr.admin.errBib('12') });
  });
  it('le dossard est facultatif', () => {
    expect(validateRunner({ ...runnerIn, bib: '' }, [{ ...runner('x1', 'B'), bib: '' }], settings)).toMatchObject({ bib: '' });
  });
  it('refuse un prénom ou un nom vide', () => {
    expect(validateRunner({ ...runnerIn, firstName: ' ' }, [], settings)).toEqual({ error: fr.admin.errRunnerName });
  });
});

describe('réglages', () => {
  const form = { name: '8 to 8', date: '2026-12-19', start: '08:00', end: '20:00', minTeamSize: '6', maxTeamSize: '8', maxSpeedKmh: '25', maxJumpKm: '15', milestoneKm: '25', minRunMin: '60', warnBeforeMin: '120', notRunAfterMin: '240', minStintMin: '5', roundMin: '15', autoPublishMin: '5', proof: 'asked' };
  it('convertit les kilomètres et les heures', () => {
    const s = validateSettings(form);
    expect(s).toMatchObject({ name: '8 to 8', maxJumpDam: 1500, milestoneDam: 2500, balance: { minRunMin: 60, warnBeforeMin: 120, notRunAfterMin: 240, minStintMin: 5 }, roundMin: 15, autoPublishMin: 5, proof: 'asked' });
    if ('error' in s) throw new Error('inattendu');
    expect((s.endAt as number) - (s.startAt as number)).toBe(12 * 3_600_000);
  });
  it('refuse une fin avant le début', () => {
    expect(validateSettings({ ...form, end: '07:00' })).toEqual({ error: fr.admin.errTimes });
  });
  it('refuse des tailles incohérentes', () => {
    expect(validateSettings({ ...form, minTeamSize: '9' })).toEqual({ error: fr.admin.errSizes });
  });
  it('refuse un tour trop court ou un mode de photo inconnu', () => {
    expect(validateSettings({ ...form, roundMin: '0', autoPublishMin: '0' })).toEqual({ error: fr.admin.errNumber });
    expect(validateSettings({ ...form, proof: 'peut-être' })).toEqual({ error: fr.admin.errNumber });
  });
  it('refuse une publication automatique qui tomberait après le tour suivant', () => {
    expect(validateSettings({ ...form, roundMin: '15', autoPublishMin: '15' })).toEqual({ error: fr.admin.errAuto });
    expect(validateSettings({ ...form, roundMin: '15', autoPublishMin: '14' })).toMatchObject({ autoPublishMin: 14 });
  });
  it('refuse un nombre illisible', () => {
    expect(validateSettings({ ...form, maxSpeedKmh: 'vite' })).toEqual({ error: fr.admin.errNumber });
  });
});
