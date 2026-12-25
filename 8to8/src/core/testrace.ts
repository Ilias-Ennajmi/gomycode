import type { Id, Runner, Team } from './types';

/** Ce qu'il faut pour lancer un test : le reste (noms, couleurs, tapis) est inventé. */
export type TestSetup = { teams: number; runners: number; referees: number; minutes: number; startNow: boolean };

/** Ce que le test a créé et ce qu'il a caché, pour tout remettre en place quand on l'arrête. */
export type TestRecord = {
  teams: Id[];
  runners: Id[];
  referees: Id[];
  hiddenTeams: Id[];
  hiddenReferees: Id[];
  setup: TestSetup;
};

export const TEST_LIMITS = { teams: [1, 12], runners: [1, 16], referees: [0, 24], minutes: [5, 720] } as const;
export const TEST_DURATIONS = [15, 30, 60, 120, 720] as const;

const TEAM_NAMES = [
  'Atlas Runners', 'Casa Pulse', 'Rabat Relay', 'Team Tanger', 'Marrakech Miles', 'Agadir Wave',
  'Fès Flyers', 'Oasis Stride', 'Ifrane Sprint', 'Essaouira Wind', 'Chefchaouen Blue', 'Dakhla Drift',
];
const COLORS = ['#ff5a36', '#20c4e8', '#ff3d8b', '#28c76f', '#a66bff', '#ffb020', '#3d7bff', '#00b8a9', '#e84393', '#7cb342', '#ff7043', '#5c6bc0'];
const FIRST = ['Yassine', 'Imane', 'Karim', 'Sara', 'Reda', 'Meryem', 'Hamza', 'Aya', 'Omar', 'Lina', 'Mehdi', 'Nadia', 'Anas', 'Salma', 'Ilyas', 'Hajar', 'Amine', 'Kenza', 'Youssef', 'Rania'];
const LAST = ['Benali', 'El Amrani', 'Tazi', 'Bennani', 'Alaoui', 'Chraibi', 'Idrissi', 'Lahlou', 'Berrada', 'Naciri', 'Fassi', 'Zniber', 'Kettani', 'Sqalli', 'Bennis', 'Squalli'];
const REFEREES = ['Arbitre Nour', 'Arbitre Samir', 'Arbitre Houda', 'Arbitre Driss', 'Arbitre Loubna', 'Arbitre Adil', 'Arbitre Zineb', 'Arbitre Tarik', 'Arbitre Ghita', 'Arbitre Badr', 'Arbitre Asmae', 'Arbitre Jalil'];

const clamp = (n: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/** Ramène chaque nombre dans des bornes raisonnables : un test ne doit jamais échouer pour une faute de frappe. */
export function normalizeSetup(s: Partial<TestSetup>): TestSetup {
  return {
    teams: clamp(s.teams ?? 4, TEST_LIMITS.teams),
    runners: clamp(s.runners ?? 6, TEST_LIMITS.runners),
    referees: clamp(s.referees ?? s.teams ?? 4, TEST_LIMITS.referees),
    minutes: clamp(s.minutes ?? 60, TEST_LIMITS.minutes),
    startNow: s.startNow ?? true,
  };
}

/**
 * Invente des équipes, des coureurs et des noms d'arbitres. Les tapis sont numérotés 1, 2, 3…
 * Les arbitres sont répartis un par tapis, puis en double sur les premiers tapis s'il y en a plus que d'équipes.
 */
export function buildTestRace(setup: TestSetup, tag: string) {
  const teams: Team[] = Array.from({ length: setup.teams }, (_, i) => ({
    id: `test-${tag}-t${i + 1}`,
    name: TEAM_NAMES[i % TEAM_NAMES.length] + (i >= TEAM_NAMES.length ? ` ${Math.floor(i / TEAM_NAMES.length) + 1}` : ''),
    color: COLORS[i % COLORS.length],
    logoId: null,
    treadmill: i + 1,
    captain: '',
    sort: i,
    archived: false,
  }));
  let n = 0;
  const runners: Runner[] = teams.flatMap((t, ti) => Array.from({ length: setup.runners }, (_, j) => {
    n += 1;
    return {
      id: `test-${tag}-r${ti + 1}-${j + 1}`,
      teamId: t.id,
      firstName: FIRST[(ti * 7 + j) % FIRST.length],
      lastName: LAST[(ti * 3 + j * 5) % LAST.length],
      bib: String(n),
      photoId: null,
      phone: '',
      size: 'M',
      sort: j,
      archived: false,
    };
  }));
  const referees = Array.from({ length: setup.referees }, (_, i) => ({
    id: `test-${tag}-a${i + 1}`,
    name: REFEREES[i % REFEREES.length] + (i >= REFEREES.length ? ` ${Math.floor(i / REFEREES.length) + 1}` : ''),
    teamId: teams[i % teams.length].id,
    sort: i,
  }));
  return { teams, runners, referees };
}
