import { describe, expect, it } from 'vitest';
import { computeRace } from '@/core/race';
import { HOUR, MIN, T0, maker, reading, settings, team } from './helpers';

const teams = [team('A'), team('B', 1)];
const END = settings.endAt;

/** Départ à T0, équipe A : relevé de base 1000 avec r1, puis deux relais. */
function basic() {
  const a = maker();
  return [
    a(reading('A', 'r1', 1000), T0 - 5 * MIN),
    a({ kind: 'start' }, T0),
    a(reading('A', 'r2', 1300), T0 + 20 * MIN),
    a(reading('A', 'r3', 1550), T0 + 40 * MIN),
  ];
}

describe('computeRace', () => {
  it('crédite la distance au coureur qui descend du tapis', () => {
    const race = computeRace(settings, teams, basic(), T0 + 50 * MIN);
    const A = race.teams.A;
    expect(A.totalDam).toBe(550);
    expect(A.currentRunnerId).toBe('r3');
    expect(A.stints.map((s) => [s.runnerId, s.dam])).toEqual([['r1', 300], ['r2', 250], ['r3', 0]]);
    expect(A.stints[2].endAt).toBeNull();
    expect(A.stints[0].runMs).toBe(20 * MIN);
    expect(A.stints[2].runMs).toBe(10 * MIN);
    expect(race.status).toBe('running');
    expect(race.startedAt).toBe(T0);
    expect(race.teams.B.totalDam).toBe(0);
  });

  it("une mise à jour sans changement de coureur prolonge le relais en cours", () => {
    const a = maker();
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 0), T0),
      a({ kind: 'start' }, T0),
      a(reading('A', 'r1', 200), T0 + 10 * MIN),
      a(reading('A', 'r1', 450), T0 + 20 * MIN),
    ], T0 + 20 * MIN);
    expect(race.teams.A.stints).toHaveLength(1);
    expect(race.teams.A.stints[0].dam).toBe(450);
    expect(race.teams.A.lastDam).toBe(450);
  });

  it('remise à zéro avec le dernier chiffre vu', () => {
    const a = maker();
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 1000), T0),
      a({ kind: 'start' }, T0),
      a(reading('A', 'r1', 0, { reset: true, damBeforeReset: 1200 }), T0 + 15 * MIN),
      a(reading('A', 'r2', 150), T0 + 30 * MIN),
    ], T0 + 30 * MIN);
    expect(race.teams.A.totalDam).toBe(350);
    expect(race.teams.A.anomalies).toEqual([]);
  });

  it('remise à zéro sans dernier chiffre : seul le nouveau segment compte', () => {
    const a = maker();
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 1000), T0),
      a({ kind: 'start' }, T0),
      a(reading('A', 'r1', 0, { reset: true }), T0 + 15 * MIN),
      a(reading('A', 'r2', 150), T0 + 30 * MIN),
    ], T0 + 30 * MIN);
    expect(race.teams.A.totalDam).toBe(150);
  });

  it("un relevé plus bas sans remise à zéro ne retire rien et laisse une alerte", () => {
    const a = maker();
    const low = a(reading('A', 'r2', 1200), T0 + 20 * MIN);
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 2000), T0),
      a({ kind: 'start' }, T0),
      low,
      a(reading('A', 'r3', 2200), T0 + 30 * MIN),
    ], T0 + 30 * MIN);
    expect(race.teams.A.totalDam).toBe(200);
    expect(race.teams.A.anomalies).toEqual([{ actionId: low.id, kind: 'lower' }]);
  });

  it("une action arrivée en retard donne le même résultat qu'à l'heure", () => {
    const a = maker();
    const inOrder = [
      a(reading('A', 'r1', 0), T0 - MIN),
      a({ kind: 'start' }, T0),
      a(reading('A', 'r2', 300), T0 + 20 * MIN),
      a(reading('A', 'r3', 520), T0 + 40 * MIN),
      a(reading('A', 'r1', 800), T0 + 60 * MIN),
      a(reading('A', 'r2', 1010), T0 + 80 * MIN),
    ];
    // La tablette hors ligne envoie les relevés 3 et 4 après les 5 et 6 : numéros d'ordre plus grands.
    const late = [0, 1, 4, 5, 2, 3].map((i, n) => ({ ...inOrder[i], seq: n + 1 }));
    const now = T0 + 90 * MIN;
    const strip = (r: ReturnType<typeof computeRace>) => ({ ...r, effective: r.effective.map((e) => e.id) });
    expect(strip(computeRace(settings, teams, late, now))).toEqual(strip(computeRace(settings, teams, inOrder, now)));
  });

  it("annuler un relevé rend sa distance au relais qui l'entoure", () => {
    const acts = basic();
    const a = maker();
    const v = { ...a({ kind: 'void', target: acts[2].id }, T0 + 45 * MIN), id: 'v1', seq: 99 };
    const race = computeRace(settings, teams, [...acts, v], T0 + 50 * MIN);
    expect(race.teams.A.totalDam).toBe(550);
    expect(race.teams.A.stints.map((s) => [s.runnerId, s.dam])).toEqual([['r1', 550], ['r3', 0]]);
    expect(race.effective.find((e) => e.id === acts[2].id)?.voided).toBe(true);
  });

  it('corriger un relevé recalcule tout', () => {
    const acts = basic();
    const a = maker();
    const e = { ...a({ kind: 'edit', target: acts[2].id, dam: 1400 }, T0 + 45 * MIN), id: 'e1', seq: 99 };
    const race = computeRace(settings, teams, [...acts, e], T0 + 50 * MIN);
    expect(race.teams.A.stints.map((s) => s.dam)).toEqual([400, 150, 0]);
    expect(race.effective.find((x) => x.id === acts[2].id)?.edited).toBe(true);
  });

  it('la dernière correction gagne, et corriger le coureur change le relais', () => {
    const acts = basic();
    const a = maker();
    const e1 = { ...a({ kind: 'edit', target: acts[2].id, dam: 1100 }, T0 + 45 * MIN), id: 'e1', seq: 98 };
    const e2 = { ...a({ kind: 'edit', target: acts[2].id, dam: 1350, runnerId: 'r9' }, T0 + 46 * MIN), id: 'e2', seq: 99 };
    const race = computeRace(settings, teams, [...acts, e1, e2], T0 + 50 * MIN);
    expect(race.teams.A.stints.map((s) => [s.runnerId, s.dam])).toEqual([['r1', 350], ['r9', 200], ['r3', 0]]);
  });

  it('ajustement avec motif', () => {
    const a = maker();
    const adj = { ...a({ kind: 'adjust', teamId: 'A', dam: -200, reason: 'pénalité' }, T0 + 45 * MIN), id: 'j1', seq: 99 };
    const race = computeRace(settings, teams, [...basic(), adj], T0 + 50 * MIN);
    expect(race.teams.A.adjustDam).toBe(-200);
    expect(race.teams.A.totalDam).toBe(350);
  });

  it('une pause générale ne compte pas dans le temps de course et ne déplace pas la fin', () => {
    const a = maker();
    const acts = [
      a(reading('A', 'r1', 0), T0),
      a({ kind: 'start' }, T0),
      a({ kind: 'pause' }, T0 + 10 * MIN),
      a({ kind: 'resume' }, T0 + 20 * MIN),
      a(reading('A', 'r2', 300), T0 + 30 * MIN),
    ];
    expect(computeRace(settings, teams, acts.slice(0, 3), T0 + 15 * MIN).status).toBe('paused');
    const race = computeRace(settings, teams, acts, T0 + 30 * MIN);
    expect(race.teams.A.stints[0].runMs).toBe(20 * MIN);
    expect(race.status).toBe('running');
    expect(race.endAt).toBe(END);
  });

  it("une pause de tapis ne touche que son équipe", () => {
    const a = maker();
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 0), T0),
      a(reading('B', 'q1', 0), T0),
      a({ kind: 'start' }, T0),
      a({ kind: 'pause', teamId: 'A' }, T0 + 10 * MIN),
    ], T0 + 25 * MIN);
    expect(race.teams.A.paused).toBe(true);
    expect(race.teams.A.pausedMs).toBe(15 * MIN);
    expect(race.teams.A.stints[0].runMs).toBe(10 * MIN);
    expect(race.teams.B.paused).toBe(false);
    expect(race.teams.B.stints[0].runMs).toBe(25 * MIN);
    expect(race.status).toBe('running');
  });

  it("le relevé saisi juste après 20 h compte en entier, le temps s'arrête à 20 h", () => {
    const a = maker();
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 0), T0),
      a({ kind: 'start' }, T0),
      a(reading('A', 'r2', 500), END - 30 * MIN),
      a(reading('A', 'r2', 1000), END + 30_000),
    ], END + MIN);
    expect(race.teams.A.totalDam).toBe(1000);
    expect(race.teams.A.stints[1].runMs).toBe(30 * MIN);
    expect(race.status).toBe('finished');
  });

  it('verrouiller puis déverrouiller', () => {
    const a = maker();
    const acts = [a({ kind: 'start' }, T0), a({ kind: 'lock' }, T0 + HOUR), a({ kind: 'unlock' }, T0 + 2 * HOUR)];
    expect(computeRace(settings, teams, acts.slice(0, 2), T0 + HOUR).locked).toBe(true);
    expect(computeRace(settings, teams, acts.slice(0, 2), T0 + HOUR).status).toBe('finished');
    expect(computeRace(settings, teams, acts, T0 + 3 * HOUR).locked).toBe(false);
  });

  it('avant le départ', () => {
    const a = maker();
    const race = computeRace(settings, teams, [a(reading('A', 'r1', 420), T0 - 10 * MIN)], T0 - MIN);
    expect(race.status).toBe('before');
    expect(race.startedAt).toBeNull();
    expect(race.teams.A.totalDam).toBe(0);
    expect(race.teams.A.stints[0].runMs).toBe(0);
  });

  it('alerte de vitesse et de saut', () => {
    const a = maker();
    const fast = a(reading('A', 'r2', 1000), T0 + 10 * MIN);
    const big = a(reading('A', 'r3', 2600), T0 + 6 * HOUR);
    const race = computeRace(settings, teams, [a(reading('A', 'r1', 0), T0), a({ kind: 'start' }, T0), fast, big], T0 + 7 * HOUR);
    expect(race.teams.A.anomalies).toEqual([
      { actionId: fast.id, kind: 'speed' },
      { actionId: big.id, kind: 'jump' },
    ]);
  });

  it('deux appareils sur la même équipe en quelques secondes', () => {
    const a = maker();
    const second = a(reading('A', 'r2', 205), T0 + 10 * MIN + 4000, 't2');
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 0), T0),
      a({ kind: 'start' }, T0),
      a(reading('A', 'r2', 200), T0 + 10 * MIN, 't1'),
      second,
      a(reading('A', 'r2', 210), T0 + 10 * MIN + 8000, 't2'),
    ], T0 + 11 * MIN);
    expect(race.teams.A.anomalies).toEqual([{ actionId: second.id, kind: 'twoDevices' }]);
  });
});

describe("corriger l'heure", () => {
  it("déplace le relevé sans confondre avec l'heure de la correction", () => {
    const a = maker();
    const r = a(reading('A', 'r2', 300), T0 + 30 * MIN);
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 0), T0),
      a({ kind: 'start' }, T0),
      r,
      a({ kind: 'edit', target: r.id, newAt: T0 + 20 * MIN }, T0 + 50 * MIN),
    ], T0 + HOUR);
    expect(race.teams.A.stints[0].runMs).toBe(20 * MIN);
    expect(race.teams.A.stints[1].startAt).toBe(T0 + 20 * MIN);
  });
});

describe('remise à zéro douteuse', () => {
  it("signale une remise à zéro dont le nouveau chiffre reste proche de l'ancien", () => {
    const a = maker();
    const race = computeRace(settings, teams, [a(reading('A', 'r1', 0), T0), a({ kind: 'start' }, T0), a(reading('A', 'r1', 1200), T0 + 60 * MIN), a(reading('A', 'r1', 2340), T0 + 120 * MIN), a(reading('A', 'r1', 2310, { reset: true }), T0 + 130 * MIN)], T0 + 3 * HOUR);
    expect(race.teams.A.anomalies.map((x) => x.kind)).toEqual(['resetHigh']);
  });
  it('une vraie remise à zéro ne déclenche rien', () => {
    const a = maker();
    const race = computeRace(settings, teams, [
      a(reading('A', 'r1', 0), T0), a({ kind: 'start' }, T0), a(reading('A', 'r1', 1200), T0 + 60 * MIN), a(reading('A', 'r1', 2340), T0 + 120 * MIN),
      a(reading('A', 'r1', 20, { reset: true, damBeforeReset: 2400 }), T0 + 125 * MIN),
    ], T0 + 3 * HOUR);
    expect(race.teams.A.anomalies).toEqual([]);
  });
});
