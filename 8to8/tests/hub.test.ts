import { describe, expect, it } from 'vitest';
import { hubChecks, refereeMessage, whatsappShare } from '@/core/hub';
import type { RaceData, Referee } from '@/core/types';
import { HOUR, runner, settings, T0, team } from './helpers';

const ref = (id: string, teamId: string, over: Partial<Referee> = {}): Referee => ({ id, name: id, teamId, codeHash: 'h', codeSeal: 'S', active: true, sort: 0, gen: 1, ...over });

const data = (over: Partial<RaceData> = {}): RaceData => ({
  version: 1, settings, actions: [], media: [], nudges: [], proofs: [],
  teams: [team('A'), team('B', 1)],
  runners: ['1', '2', '3', '4', '5', '6'].flatMap((n) => [runner(`a${n}`, 'A'), runner(`b${n}`, 'B')]),
  referees: [ref('ra', 'A'), ref('rb', 'B')],
  ...over,
});

const state = (d: RaceData, adminSaved = true) => Object.fromEntries(hubChecks(d, { now: T0 - HOUR, adminSaved }).map((c) => [c.key, c.ok]));

describe('vérifications du matin', () => {
  it('deux équipes sur le même tapis : signalé', () => {
    const d = data();
    d.teams = d.teams.map((t) => ({ ...t, treadmill: 1 }));
    expect(state(d).treadmills).toBe(false);
  });

  it('tout est prêt', () => {
    expect(Object.values(state(data())).every(Boolean)).toBe(true);
  });
  it('répétition encore active', () => {
    expect(state(data({ settings: { ...settings, rehearsal: true } })).rehearsal).toBe(false);
  });
  it('un tapis sans arbitre actif', () => {
    expect(state(data({ referees: [ref('ra', 'A'), ref('rb', 'B', { active: false })] })).referees).toBe(false);
  });
  it('un code d’arbitre inconnu de la page (créé avant elle)', () => {
    expect(state(data({ referees: [ref('ra', 'A'), ref('rb', 'B', { codeSeal: undefined })] })).codes).toBe(false);
  });
  it('les arbitres désactivés ne comptent pas pour les codes', () => {
    expect(state(data({ referees: [ref('ra', 'A'), ref('rb', 'B'), ref('old', 'B', { active: false, codeSeal: null })] })).codes).toBe(true);
  });
  it('une équipe trop petite', () => {
    const d = data();
    expect(state({ ...d, runners: d.runners.filter((r) => r.id !== 'b6') }).teams).toBe(false);
  });
  it('les équipes archivées ne comptent pas', () => {
    const d = data();
    expect(state({ ...d, teams: [...d.teams, { ...team('Z', 2), archived: true }] }).teams).toBe(true);
  });
  it('aucune équipe : pas prêt', () => {
    expect(state(data({ teams: [], runners: [], referees: [] })).teams).toBe(false);
  });
  it('mot de passe pas encore enregistré ici', () => {
    expect(state(data(), false).password).toBe(false);
  });
  it('horaires déjà passés', () => {
    expect(Object.fromEntries(hubChecks(data(), { now: T0 + 13 * HOUR, adminSaved: true }).map((c) => [c.key, c.ok])).times).toBe(false);
  });
});

describe('message pour un arbitre', () => {
  it('contient le lien, le code lisible et son tapis', () => {
    const m = refereeMessage({ name: 'Sara', treadmill: 3, team: 'Les Gazelles', code: '123456', link: 'https://x.app/arbitre/login?code=123456' });
    expect(m).toContain('Sara');
    expect(m).toContain('3');
    expect(m).toContain('Les Gazelles');
    expect(m).toContain('123 456');
    expect(m).toContain('https://x.app/arbitre/login?code=123456');
  });
  it('lien WhatsApp encodé', () => {
    expect(whatsappShare('a b&c')).toBe('https://wa.me/?text=a%20b%26c');
  });
});
