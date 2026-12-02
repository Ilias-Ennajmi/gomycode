import { paceMsPerKm } from './km';
import type { Race } from './race';
import type { Id, Runner, Settings, Team } from './types';

const HOUR = 3_600_000;

export type RankRow = { teamId: Id; rank: number; totalDam: number; gapDam: number };

/** Classement par distance. Égalité = même rang. L'écart est celui avec la ligne du dessus. */
export function ranking(race: Race, teams: Team[]): RankRow[] {
  const rows = teams
    .filter((t) => !t.archived || (race.teams[t.id]?.totalDam ?? 0) !== 0)
    .map((t) => ({ t, total: race.teams[t.id]?.totalDam ?? 0 }))
    .sort((a, b) => b.total - a.total || a.t.sort - b.t.sort || a.t.id.localeCompare(b.t.id));
  return rows.map((r, i) => {
    const above = rows[i - 1];
    let rank = i + 1;
    for (let j = i - 1; j >= 0 && rows[j].total === r.total; j--) rank = j + 1;
    return { teamId: r.t.id, rank, totalDam: r.total, gapDam: above ? above.total - r.total : 0 };
  });
}

export type Moment = {
  id: string;
  at: number;
  kind: 'overtake' | 'teamMilestone' | 'eventMilestone' | 'hour' | 'finalHour';
  teamId?: Id;
  otherTeamId?: Id;
  dam?: number;
  hour?: number;
};

/** Les temps forts, rejoués depuis le journal : mêmes entrées, mêmes identifiants. */
export function moments(settings: Settings, teams: Team[], race: Race, now: number): Moment[] {
  const out: Moment[] = [];
  const total: Record<Id, number> = {};
  for (const t of teams) total[t.id] = 0;
  const step = settings.milestoneDam;
  const eventStep = step * 4;
  let combined = 0;

  for (const c of race.credits) {
    const before = total[c.teamId] ?? 0;
    const after = before + c.dam;
    total[c.teamId] = after;
    if (c.adjust) {
      combined += c.dam;
      continue;
    }
    // Dépassement : strictement derrière avant, strictement devant après. On garde l'équipe la mieux placée.
    let best: Id | null = null;
    for (const [id, v] of Object.entries(total)) {
      if (id === c.teamId || !(before < v && after > v)) continue;
      if (best === null || v > total[best]) best = id;
    }
    if (best) out.push({ id: `ov:${c.actionId}`, at: c.at, kind: 'overtake', teamId: c.teamId, otherTeamId: best });
    if (step > 0) {
      for (let k = Math.floor(before / step) + 1; k * step <= after; k++) {
        out.push({ id: `tm:${c.teamId}:${k}`, at: c.at, kind: 'teamMilestone', teamId: c.teamId, dam: k * step });
      }
      for (let k = Math.floor(combined / eventStep) + 1; k * eventStep <= combined + c.dam; k++) {
        out.push({ id: `em:${k}`, at: c.at, kind: 'eventMilestone', dam: k * eventStep });
      }
    }
    combined += c.dam;
  }

  if (race.startedAt !== null) {
    const finalAt = race.endAt - HOUR;
    for (let h = 1; race.startedAt + h * HOUR < finalAt && race.startedAt + h * HOUR <= now; h++) {
      out.push({ id: `hr:${h}`, at: race.startedAt + h * HOUR, kind: 'hour', hour: h });
    }
    if (now >= finalAt && finalAt > race.startedAt) out.push({ id: 'fh', at: finalAt, kind: 'finalHour' });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Les temps forts à annoncer à l'écran : ceux qu'on n'a jamais vus ET qui viennent de se produire.
 * Une saisie arrivée en retard ou une correction réécrivent l'histoire ; on la garde juste, sans la rejouer.
 * `seen` est complété au passage.
 */
export function freshMoments(list: Moment[], seen: Set<string>, now: number, maxAgeMs = 90_000): Moment[] {
  const out: Moment[] = [];
  for (const m of list) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    if (now - m.at <= maxAgeMs) out.push(m);
  }
  return out;
}

export type RunnerStat = {
  runnerId: Id;
  teamId: Id;
  dam: number;
  runMs: number;
  stints: number;
  bestPaceMsPerKm: number | null;
  longestStintDam: number;
  sharePct: number;
  timeSharePct: number;
};

/** Un relais plus court qu'un kilomètre ne compte pas pour les records d'allure. */
const PACE_MIN_DAM = 100;

export function runnerStats(race: Race, runners: Runner[]): RunnerStat[] {
  const map = new Map<Id, RunnerStat>();
  const get = (runnerId: Id, teamId: Id) => {
    let s = map.get(runnerId);
    if (!s) {
      s = { runnerId, teamId, dam: 0, runMs: 0, stints: 0, bestPaceMsPerKm: null, longestStintDam: 0, sharePct: 0, timeSharePct: 0 };
      map.set(runnerId, s);
    }
    return s;
  };
  for (const r of runners) get(r.id, r.teamId);
  for (const T of Object.values(race.teams)) {
    const teamDam = T.stints.reduce((n, s) => n + s.dam, 0);
    const teamMs = T.stints.reduce((n, s) => n + s.runMs, 0);
    for (const st of T.stints) {
      const s = get(st.runnerId, T.teamId);
      s.dam += st.dam;
      s.runMs += st.runMs;
      s.stints += 1;
      s.longestStintDam = Math.max(s.longestStintDam, st.dam);
      const pace = st.dam >= PACE_MIN_DAM ? paceMsPerKm(st.dam, st.runMs) : null;
      if (pace !== null && (s.bestPaceMsPerKm === null || pace < s.bestPaceMsPerKm)) s.bestPaceMsPerKm = pace;
    }
    for (const s of map.values()) {
      if (s.teamId !== T.teamId) continue;
      s.sharePct = teamDam > 0 ? (s.dam / teamDam) * 100 : 0;
      s.timeSharePct = teamMs > 0 ? (s.runMs / teamMs) * 100 : 0;
    }
  }
  return [...map.values()];
}

export type BalanceFlag = { teamId: Id; runnerId: Id; kind: 'notRun' | 'overShare' | 'underMin' };

/** Alertes d'équilibre. Rien avant le délai `notRunAfterMin` : en début de course, tout est déséquilibré. */
export function balanceFlags(settings: Settings, race: Race, runners: Runner[], now: number): BalanceFlag[] {
  if (race.startedAt === null) return [];
  const elapsed = Math.min(now, race.endAt) - race.startedAt;
  if (elapsed < settings.balance.notRunAfterMin * 60_000) return [];
  const duration = race.endAt - race.startedAt;
  const active = new Set(runners.filter((r) => !r.archived).map((r) => r.id));
  const out: BalanceFlag[] = [];
  for (const s of runnerStats(race, runners)) {
    if (!active.has(s.runnerId)) continue;
    const flag = (kind: BalanceFlag['kind']) => out.push({ teamId: s.teamId, runnerId: s.runnerId, kind });
    if (s.stints === 0) flag('notRun');
    if (s.sharePct > settings.balance.maxSharePct) flag('overShare');
    if (settings.balance.minDam > 0 && s.stints > 0 && (s.dam * duration) / elapsed < settings.balance.minDam) flag('underMin');
  }
  return out;
}

/** Distance cumulée par équipe : un point au départ, un par gain, un à l'instant présent. */
export function hourly(race: Race, teams: Team[], now: number): { teamId: Id; points: { t: number; dam: number }[] }[] {
  if (race.startedAt === null) return teams.map((t) => ({ teamId: t.id, points: [] }));
  const end = Math.min(now, race.endAt);
  return teams.map((t) => {
    const points = [{ t: race.startedAt as number, dam: 0 }];
    let dam = 0;
    for (const c of race.credits) {
      if (c.teamId !== t.id) continue;
      dam += c.dam;
      points.push({ t: c.at, dam });
    }
    points.push({ t: Math.max(end, points[points.length - 1].t), dam });
    return { teamId: t.id, points };
  });
}

export type Records = {
  longestStint: { runnerId: Id; dam: number } | null;
  fastestStint: { runnerId: Id; msPerKm: number } | null;
  mostStints: { runnerId: Id; n: number } | null;
};

export function records(race: Race): Records {
  let longestStint: Records['longestStint'] = null;
  let fastestStint: Records['fastestStint'] = null;
  const count = new Map<Id, { n: number; dam: number }>();
  for (const T of Object.values(race.teams)) {
    for (const st of T.stints) {
      if (st.dam > 0 && (!longestStint || st.dam > longestStint.dam)) longestStint = { runnerId: st.runnerId, dam: st.dam };
      const pace = st.dam >= PACE_MIN_DAM ? paceMsPerKm(st.dam, st.runMs) : null;
      if (pace !== null && (!fastestStint || pace < fastestStint.msPerKm)) fastestStint = { runnerId: st.runnerId, msPerKm: pace };
      const c = count.get(st.runnerId) ?? { n: 0, dam: 0 };
      count.set(st.runnerId, { n: c.n + 1, dam: c.dam + st.dam });
    }
  }
  let mostStints: Records['mostStints'] = null;
  let bestDam = -1;
  for (const [runnerId, c] of count) {
    if (!mostStints || c.n > mostStints.n || (c.n === mostStints.n && c.dam > bestDam)) {
      mostStints = { runnerId, n: c.n };
      bestDam = c.dam;
    }
  }
  return { longestStint, fastestStint, mostStints };
}
