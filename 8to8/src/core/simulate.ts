import type { Id, NewAction, RaceData } from './types';

const MIN = 60_000;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fabrique une course fictive mais crédible jusqu'à l'instant `until`, pour répéter avant le jour J :
 * relevés de départ, départ à l'heure prévue, relais toutes les 8 à 25 minutes entre 9 et 15 km/h,
 * quelques mises à jour, une pause générale de six minutes et une saisie annulée.
 * La même graine redonne exactement la même course.
 */
export function simulate(data: RaceData, until: number, seed: number): NewAction[] {
  const rnd = mulberry32(seed);
  const { startAt, endAt } = data.settings;
  const stop = Math.min(until, endAt);
  const out: (NewAction & { order: number })[] = [];
  let n = 0;
  const push = (at: number, p: Record<string, unknown>) => {
    n += 1;
    out.push({ ...(p as object), id: `sim-${seed}-${String(n).padStart(5, '0')}`, at: Math.round(at), device: 'simulation', order: n } as NewAction & { order: number });
    return out[out.length - 1];
  };

  // Pause générale un peu avant la mi-course.
  const pauseFrom = startAt + (endAt - startAt) * 0.43;
  const pauseTo = pauseFrom + Math.max(MIN, 6 * MIN * Math.min(1, (endAt - startAt) / (12 * 60 * MIN)));
  const active = (from: number, to: number) => Math.max(0, to - from - Math.max(0, Math.min(to, pauseTo) - Math.max(from, pauseFrom)));

  const teams = data.teams.filter((t) => !t.archived).sort((a, b) => a.sort - b.sort);
  // Relais de 8 à 25 minutes sur 12 heures ; plus courts, à la même proportion, pour un test d'un quart d'heure.
  const scale = Math.min(1, Math.max(0.08, (endAt - startAt) / (12 * 60 * MIN)));
  let voidTarget: { id: Id; at: number } | null = null;

  teams.forEach((team, ti) => {
    const own = data.runners.filter((r) => r.teamId === team.id && !r.archived).sort((a, b) => a.sort - b.sort);
    if (own.length === 0) return;
    let dam = Math.round(rnd() * 4000);
    const baselineAt = Math.min(startAt - 10 * MIN, until) + ti * 1000;
    push(baselineAt, { kind: 'reading', teamId: team.id, runnerId: own[0].id, dam });
    if (stop < startAt) return;

    const teamSpeed = 9.6 + rnd() * 4.4;
    let k = 0;
    let last = startAt;
    let forcedUpdate = ti === 0;
    for (;;) {
      const stint = (8 + rnd() * 17) * MIN * scale;
      let at = last + stint;
      if (at > pauseFrom && at < pauseTo) at = pauseTo + rnd() * 2 * MIN;
      const speed = teamSpeed + (rnd() - 0.5) * 1.6;
      // Une mise à jour à mi-relais, de temps en temps.
      if (forcedUpdate || rnd() < 0.2) {
        const mid = last + (at - last) * 0.5;
        if (mid <= stop && !(mid > pauseFrom && mid < pauseTo)) {
          dam += Math.round((speed * active(last, mid)) / 36_000);
          const u = push(mid, { kind: 'reading', teamId: team.id, runnerId: own[k % own.length].id, dam });
          if (forcedUpdate) voidTarget = { id: u.id, at: mid };
          forcedUpdate = false;
          last = mid;
        }
      }
      if (at > stop) break;
      dam += Math.round((speed * active(last, at)) / 36_000);
      k += 1;
      push(at, { kind: 'reading', teamId: team.id, runnerId: own[k % own.length].id, dam });
      last = at;
    }
  });

  if (stop >= startAt) push(startAt, { kind: 'start' });
  if (stop >= pauseFrom) push(pauseFrom, { kind: 'pause' });
  if (stop >= pauseTo) push(pauseTo, { kind: 'resume' });
  const target = voidTarget as { id: Id; at: number } | null;
  if (target && target.at + 20_000 <= stop) push(target.at + 20_000, { kind: 'void', target: target.id });

  return out.sort((a, b) => a.at - b.at || a.order - b.order).map(({ order: _order, ...a }) => a as NewAction);
}
