import { describe, expect, it } from 'vitest';
import { IMPORT_MESSAGES, parseSheet, planImport, splitCells } from '@/core/importer';
import { runner, settings, team } from './helpers';

const PALETTE = ['#111111', '#222222', '#333333'];
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const empty = { teams: [], runners: [], settings };

describe('splitCells', () => {
  it('lit les cellules copiées depuis un tableur (tabulations)', () => {
    expect(splitCells('Équipe\tPrénom\nA\tSara\n')).toEqual([['Équipe', 'Prénom'], ['A', 'Sara']]);
  });
  it('lit un CSV à points-virgules avec guillemets', () => {
    expect(splitCells('a;b\r\n"x;y";"il dit ""oui"""')).toEqual([['a', 'b'], ['x;y', 'il dit "oui"']]);
  });
  it('lit un CSV à virgules', () => {
    expect(splitCells('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('parseSheet', () => {
  it("reconnaît les en-têtes, accents et majuscules compris, et saute les lignes vides", () => {
    const r = parseSheet('ÉQUIPE\tN° Tapis\tPrénom\tNom\tDossard\tTéléphone\n\nLions\t2\tSara\tAlami\t12\t0611223344\n');
    expect(r.issues).toEqual([]);
    expect(r.rows).toEqual([{ line: 3, team: 'Lions', treadmill: '2', firstName: 'Sara', lastName: 'Alami', bib: '12', phone: '0611223344', size: '', captain: '' }]);
  });
  it('coupe un nom complet en prénom et nom', () => {
    const r = parseSheet('Equipe,Nom complet\nLions,Sara Ben Alami');
    expect(r.rows[0]).toMatchObject({ firstName: 'Sara', lastName: 'Ben Alami' });
  });
  it("refuse un en-tête sans équipe ou sans noms", () => {
    expect(parseSheet('Prénom\tNom\nSara\tAlami').issues[0].message).toBe(IMPORT_MESSAGES.header);
    expect(parseSheet('Équipe\tDossard\nA\t1').issues[0].message).toBe(IMPORT_MESSAGES.header);
  });
  it('signale un collage vide', () => {
    expect(parseSheet('  \n').issues[0].message).toBe(IMPORT_MESSAGES.empty);
    expect(parseSheet('Équipe\tPrénom\tNom\n').issues[0].message).toBe(IMPORT_MESSAGES.empty);
  });
});

describe('planImport', () => {
  const sheet = [
    'Équipe\tTapis\tPrénom\tNom\tDossard\tTéléphone',
    'Lions\t1\tSara\tAlami\t11\t0611',
    'Lions\t\tYassine\tBenali\t12\t0612',
    'Aigles\t2\tNora\tFassi\t21\t0621',
  ].join('\n');

  it('crée les équipes et les coureurs, couleurs et ordre compris', () => {
    const p = planImport(sheet, empty, ids(), PALETTE);
    expect(p.issues).toEqual([]);
    expect(p.counts).toEqual({ newTeams: 2, newRunners: 3, updatedRunners: 0 });
    expect(p.teams.map((t) => [t.name, t.treadmill, t.color])).toEqual([['Lions', 1, '#111111'], ['Aigles', 2, '#222222']]);
    const lions = p.teams[0].id;
    expect(p.runners.filter((r) => r.teamId === lions).map((r) => [r.firstName, r.sort, r.bib, r.phone])).toEqual([['Sara', 0, '11', '0611'], ['Yassine', 1, '12', '0612']]);
  });

  it("donne le premier tapis libre à une équipe sans numéro", () => {
    const p = planImport('Équipe\tPrénom\tNom\nNouveaux\tA\tB', { ...empty, teams: [team('x', 0)] }, ids(), PALETTE);
    expect(p.teams[0].treadmill).toBe(2);
  });

  it("met à jour un coureur déjà saisi au lieu de le doubler, et garde ce que le tableau laisse vide", () => {
    const t = { ...team('t1'), name: 'Lions' };
    const r = { ...runner('r1', 't1'), firstName: 'Sara', lastName: 'Alami', bib: '11', phone: '0600', size: 'S' };
    const p = planImport('Équipe\tPrénom\tNom\tTéléphone\nlions\tsara\tALAMI\t0699', { ...empty, teams: [t], runners: [r] }, ids(), PALETTE);
    expect(p.counts).toEqual({ newTeams: 0, newRunners: 0, updatedRunners: 1 });
    expect(p.runners).toEqual([{ ...r, phone: '0699' }]);
  });

  it("n'importe rien à la moindre erreur, et dit laquelle et où", () => {
    const bad = `${sheet}\nAigles\t2\tSans\t\t22\t`;
    const p = planImport(bad, empty, ids(), PALETTE);
    expect(p.issues).toEqual([{ line: 5, message: IMPORT_MESSAGES.noName }]);
    expect(p.teams).toEqual([]);
    expect(p.runners).toEqual([]);
  });

  it('refuse un dossard en double, même dans le tableau', () => {
    const p = planImport('Équipe\tPrénom\tNom\tDossard\nA\tUn\tX\t7\nA\tDeux\tY\t7', empty, ids(), PALETTE);
    expect(p.issues.map((i) => i.line)).toEqual([3]);
  });

  it("refuse deux numéros de tapis pour une équipe, et un tapis déjà pris", () => {
    const two = planImport('Équipe\tTapis\tPrénom\tNom\nA\t1\tUn\tX\nA\t2\tDeux\tY', empty, ids(), PALETTE);
    expect(two.issues[0]).toEqual({ line: 3, message: IMPORT_MESSAGES.treadmillConflict('A', '1', '2') });
    const taken = planImport('Équipe\tTapis\tPrénom\tNom\nB\t1\tUn\tX', { ...empty, teams: [team('x', 0)] }, ids(), PALETTE);
    expect(taken.issues[0].message).toBe(IMPORT_MESSAGES.treadmillTaken(1, 'Équipe x'));
  });

  it("refuse une équipe qui dépasse le maximum de coureurs", () => {
    const lines = ['Équipe\tPrénom\tNom', ...Array.from({ length: settings.maxTeamSize + 1 }, (_, i) => `A\tP${i}\tN${i}`)];
    const p = planImport(lines.join('\n'), empty, ids(), PALETTE);
    expect(p.issues).toHaveLength(1);
    expect(p.issues[0].line).toBe(settings.maxTeamSize + 2);
  });
});
