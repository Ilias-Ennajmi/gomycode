import { describe, expect, it } from 'vitest';
import { computeRace } from '@/core/race';
import { hourBoards, moments } from '@/core/stats';
import { withClockTime } from '@/core/time';
import { HOUR, MIN, T0, maker, reading, settings, team } from './helpers';

const teams = [team('A', 0), team('B', 1)];

function race(now: number, extra: (a: ReturnType<typeof maker>) => ReturnType<ReturnType<typeof maker>>[] = () => []) {
  const a = maker();
  const acts = [
    a(reading('A', 'a1', 0), T0), a(reading('B', 'b1', 0), T0), a({ kind: 'start' }, T0),
    a(reading('A', 'a1', 1500), T0 + 90 * MIN),
    ...extra(a),
  ];
  return computeRace(settings, teams, acts, now);
}

describe("le sprint de l'heure", () => {
  it('répartit un relevé à cheval sur deux heures au prorata du temps', () => {
    const h = hourBoards(race(T0 + 100 * MIN), teams, T0 + 100 * MIN);
    expect(h.done[0].rows.find((r) => r.teamId === 'A')?.dam).toBe(1000);
    expect(h.current).toMatchObject({ hour: 2 });
    expect(h.current?.rows.find((r) => r.teamId === 'A')?.dam).toBe(500);
  });

  it("une heure n'est acquise que lorsque chaque équipe a un relevé postérieur", () => {
    const now = T0 + 100 * MIN;
    const open = hourBoards(race(now), teams, now);
    expect(open.done[0].settledAt).toBeNull();
    expect(open.wins).toEqual({});
    const closed = hourBoards(race(now, (a) => [a(reading('B', 'b1', 1800), T0 + 95 * MIN)]), teams, now);
    // B : 1800 en 95 min -> 1137 dans la première heure, devant A (1000). Acquise au dernier des deux relevés.
    expect(closed.done[0].settledAt).toBe(T0 + 95 * MIN);
    expect(closed.done[0].rows[0]).toEqual({ teamId: 'B', dam: 1137 });
    expect(closed.wins).toEqual({ B: 1 });
  });

  it("annonce le vainqueur de l'heure au moment où elle est acquise", () => {
    const now = T0 + 100 * MIN;
    const r = race(now, (a) => [a(reading('B', 'b1', 1800), T0 + 95 * MIN)]);
    const wins = moments(settings, teams, r, now).filter((m) => m.kind === 'hourWin');
    expect(wins).toEqual([{ id: 'hw:1', at: T0 + 95 * MIN, kind: 'hourWin', teamId: 'B', dam: 1137, hour: 1 }]);
  });

  it('un ajustement ne compte pas dans le sprint', () => {
    const now = T0 + 100 * MIN;
    const h = hourBoards(race(now, (a) => [a({ kind: 'adjust', teamId: 'A', dam: 900, reason: 'bonus' }, T0 + 30 * MIN)]), teams, now);
    expect(h.done[0].rows.find((r) => r.teamId === 'A')?.dam).toBe(1000);
  });

  it('avant le départ : rien', () => {
    const a = maker();
    const r = computeRace(settings, teams, [a(reading('A', 'a1', 0), T0 - MIN)], T0 - 30_000);
    expect(hourBoards(r, teams, T0 - 30_000)).toEqual({ current: null, done: [], wins: {} });
  });

  it('après la fin, il ne reste pas d’heure en cours', () => {
    const now = settings.endAt + HOUR;
    expect(hourBoards(race(now), teams, now).current).toBeNull();
    expect(hourBoards(race(now), teams, now).done).toHaveLength(12);
  });
});

describe("corriger l'heure d'un relevé", () => {
  const at = Date.UTC(2026, 11, 19, 14, 30, 12);
  it('garde le jour, change l’heure', () => {
    expect(withClockTime(at, '14:27:40')).toBe(Date.UTC(2026, 11, 19, 14, 27, 40));
    expect(withClockTime(at, '09:05')).toBe(Date.UTC(2026, 11, 19, 9, 5, 0));
  });
  it('refuse une heure illisible', () => {
    for (const bad of ['', '25:00', '14h27', '14:61:00', '14:27:99']) expect(withClockTime(at, bad)).toBeNull();
  });
});
