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
  kind: 'overtake' | 'teamMilestone' | 'eventMilestone' | 'hour' | 'finalHour' | 'hourWin';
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

  for (const h of hourBoards(race, teams, now).done) {
    const top = h.rows[0];
    if (h.settledAt !== null && top && top.dam > 0) out.push({ id: `hw:${h.hour}`, at: h.settledAt, kind: 'hourWin', teamId: top.teamId, dam: top.dam, hour: h.hour });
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

/**
 * `notRun` : pas encore monté sur le tapis. `endShort` : rappel avant la fin, encore sous son minimum mais il
 * peut l'atteindre. `underMin` : ne peut plus l'atteindre, même en courant tout le temps restant.
 */
export type BalanceFlag = { teamId: Id; runnerId: Id; kind: 'notRun' | 'endShort' | 'underMin'; /** Temps qu'il lui manque pour son minimum. */ missingMs: number };

/**
 * Temps minimum par coureur : `minRunMin`, sans dépasser la part égale (durée de la course ÷ nombre de coureurs).
 * Un seul coureur court à la fois : au-delà de la part égale, le minimum serait intenable pour toute l'équipe.
 */
export function minRunMs(settings: Settings, runnerCount: number): number {
  if (runnerCount <= 0 || settings.balance.minRunMin <= 0) return 0;
  return Math.min(settings.balance.minRunMin * 60_000, Math.floor((settings.endAt - settings.startAt) / runnerCount));
}

export type BalanceRow = {
  teamId: Id;
  minMs: number;
  /** Temps qu'il reste à courir, tous coureurs confondus, pour que chacun atteigne le minimum. */
  needMs: number;
  remainingMs: number;
  /** Faux quand le temps qui reste ne suffit plus : un seul coureur court à la fois. */
  feasible: boolean;
  runners: { runnerId: Id; runMs: number; missingMs: number }[];
};

export function balanceRows(settings: Settings, race: Race, runners: Runner[], now: number): BalanceRow[] {
  const remainingMs = Math.max(0, race.endAt - Math.max(now, race.startedAt ?? settings.startAt));
  const stats = new Map(runnerStats(race, runners).map((s) => [s.runnerId, s]));
  const byTeam = new Map<Id, Runner[]>();
  for (const r of runners) if (!r.archived) byTeam.set(r.teamId, [...(byTeam.get(r.teamId) ?? []), r]);
  const out: BalanceRow[] = [];
  for (const [teamId, list] of byTeam) {
    const minMs = minRunMs(settings, list.length);
    const rows = list
      .sort((a, b) => a.sort - b.sort)
      .map((r) => {
        const runMs = stats.get(r.id)?.runMs ?? 0;
        return { runnerId: r.id, runMs, missingMs: Math.max(0, minMs - runMs) };
      });
    const needMs = rows.reduce((n, r) => n + r.missingMs, 0);
    out.push({ teamId, minMs, needMs, remainingMs, feasible: needMs <= remainingMs, runners: rows });
  }
  return out;
}

/**
 * Délais des alertes, ramenés à la durée de la course pour qu'un test d'une heure se comporte comme la vraie course
 * en accéléré : rappel au plus dans le dernier sixième, « n'a pas couru » au plus après le premier tiers.
 * Sur 12 heures (2 h et 4 h), rien ne change.
 */
export function alertDelays(settings: Settings): { warnBeforeMs: number; notRunAfterMs: number } {
  const duration = Math.max(0, settings.endAt - settings.startAt);
  return {
    warnBeforeMs: Math.min(settings.balance.warnBeforeMin * 60_000, Math.floor(duration / 6)),
    notRunAfterMs: Math.min(settings.balance.notRunAfterMin * 60_000, Math.floor(duration / 3)),
  };
}

/**
 * Temps minimum sur le tapis à chaque passage. Ramené à la durée de la course comme les alertes (au plus 1/48 :
 * 15 min sur 12 heures, donc 5 min inchangées), pour qu'un test court ne signale pas tous ses relais.
 */
export function minStintMs(settings: Settings): number {
  if (settings.balance.minStintMin <= 0) return 0;
  return Math.min(settings.balance.minStintMin * 60_000, Math.floor(Math.max(0, settings.endAt - settings.startAt) / 48));
}

/** Fin de la règle : la dernière heure est libre (sprints). Sur un test court, le dernier douzième de la course. */
export function stintRuleEndsAt(settings: Settings): number {
  return settings.endAt - Math.min(60 * 60_000, Math.floor(Math.max(0, settings.endAt - settings.startAt) / 12));
}

/** Minimum par passage en vigueur à l'instant `at` : nul dans la dernière heure. */
export function minStintMsAt(settings: Settings, at: number): number {
  return at >= stintRuleEndsAt(settings) ? 0 : minStintMs(settings);
}

export type ShortStint = { teamId: Id; runnerId: Id; startAt: number; endAt: number; runMs: number };

/** Relais terminés par un changement de coureur avant le minimum. Ils comptent quand même : on les signale seulement. */
export function shortStints(settings: Settings, race: Race): ShortStint[] {
  const min = minStintMs(settings);
  if (min <= 0 || race.startedAt === null) return [];
  const out: ShortStint[] = [];
  const free = stintRuleEndsAt(settings);
  for (const T of Object.values(race.teams)) {
    for (const s of T.stints) {
      if (s.endAt === null || s.endAt >= free || s.endAt <= race.startedAt || s.endAt >= race.endAt || s.runMs >= min) continue;
      out.push({ teamId: T.teamId, runnerId: s.runnerId, startAt: s.startAt, endAt: s.endAt, runMs: s.runMs });
    }
  }
  return out.sort((a, b) => b.endAt - a.endAt);
}

/**
 * Alertes d'équilibre. « N'a pas couru » : rien avant le délai `notRunAfterMin`, en début de course tout est
 * déséquilibré. « Sous le minimum » : le coureur ne peut plus atteindre son minimum, même en courant tout le temps restant.
 */
export function balanceFlags(settings: Settings, race: Race, runners: Runner[], now: number): BalanceFlag[] {
  if (race.startedAt === null) return [];
  const elapsed = Math.min(now, race.endAt) - race.startedAt;
  const out: BalanceFlag[] = [];
  const stats = new Map(runnerStats(race, runners).map((s) => [s.runnerId, s]));
  const delays = alertDelays(settings);
  const warnAt = delays.warnBeforeMs > 0 ? race.endAt - delays.warnBeforeMs : Infinity;
  for (const row of balanceRows(settings, race, runners, now)) {
    for (const r of row.runners) {
      if (elapsed >= delays.notRunAfterMs && (stats.get(r.runnerId)?.stints ?? 0) === 0) out.push({ teamId: row.teamId, runnerId: r.runnerId, kind: 'notRun', missingMs: r.missingMs });
      if (r.missingMs > row.remainingMs) out.push({ teamId: row.teamId, runnerId: r.runnerId, kind: 'underMin', missingMs: r.missingMs });
      else if (r.missingMs > 0 && now >= warnAt) out.push({ teamId: row.teamId, runnerId: r.runnerId, kind: 'endShort', missingMs: r.missingMs });
    }
  }
  return out;
}

/**
 * Ce qu'une publication annonce à l'écran : le changement net entre l'ancien et le nouveau classement publié,
 * pas tout ce qui s'est passé pendant le quart d'heure. Trois annonces au plus, la tête de course d'abord.
 */
export function publishMoments(settings: Settings, teams: Team[], before: Race, after: Race, at: number, key: string | number): Moment[] {
  const was = new Map(ranking(before, teams).map((r) => [r.teamId, r]));
  const rows = ranking(after, teams);
  const overtakes: Moment[] = [];
  for (const r of rows) {
    const old = was.get(r.teamId);
    if (!old || r.totalDam <= 0) continue;
    // La mieux classée des équipes qui étaient strictement devant et sont maintenant strictement derrière.
    const passed = rows.find((o) => {
      const oldO = was.get(o.teamId);
      return o.teamId !== r.teamId && oldO && oldO.totalDam > old.totalDam && o.totalDam < r.totalDam;
    });
    if (passed) overtakes.push({ id: `pov:${key}:${r.teamId}`, at, kind: 'overtake', teamId: r.teamId, otherTeamId: passed.teamId });
  }
  const miles: Moment[] = [];
  const step = settings.milestoneDam;
  if (step > 0) {
    const sum = (rs: RankRow[]) => rs.reduce((n, r) => n + Math.max(0, r.totalDam), 0);
    const ev0 = Math.floor(sum([...was.values()]) / (step * 4));
    const ev1 = Math.floor(sum(rows) / (step * 4));
    if (ev1 > ev0) miles.push({ id: `em:${ev1}`, at, kind: 'eventMilestone', dam: ev1 * step * 4 });
    for (const r of rows) {
      const k0 = Math.floor(Math.max(0, was.get(r.teamId)?.totalDam ?? 0) / step);
      const k1 = Math.floor(Math.max(0, r.totalDam) / step);
      if (k1 > k0) miles.push({ id: `tm:${r.teamId}:${k1}`, at, kind: 'teamMilestone', teamId: r.teamId, dam: k1 * step });
    }
  }
  return [...overtakes, ...miles].slice(0, 3);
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

export type HourBoard = { hour: number; rows: { teamId: Id; dam: number }[] };

/**
 * Le sprint de l'heure : la distance de chaque équipe heure par heure, pour donner à gagner autre chose
 * que le total. Un relevé à cheval sur deux heures est réparti au prorata du temps. Une heure n'est
 * acquise (`settledAt`) que lorsque chaque équipe en course a un relevé postérieur à sa fin : avant,
 * il manque encore des kilomètres.
 */
export function hourBoards(race: Race, teams: Team[], now: number): { current: HourBoard | null; done: (HourBoard & { settledAt: number | null })[]; wins: Record<Id, number> } {
  const start = race.startedAt;
  if (start === null) return { current: null, done: [], wins: {} };
  const count = Math.max(1, Math.ceil((race.endAt - start) / HOUR));
  const active = teams.filter((t) => !t.archived);
  const sums = Array.from({ length: count }, () => new Map<Id, number>(active.map((t) => [t.id, 0])));

  for (const c of race.credits) {
    if (c.adjust || !sums[0].has(c.teamId)) continue;
    const from = Math.min(Math.max(c.from, start), race.endAt);
    const to = Math.min(Math.max(c.at, from), race.endAt);
    if (to === from) {
      const h = Math.min(count - 1, Math.max(0, Math.floor((to - start - 1) / HOUR)));
      sums[h].set(c.teamId, (sums[h].get(c.teamId) ?? 0) + c.dam);
      continue;
    }
    for (let h = Math.floor((from - start) / HOUR); h < count && start + h * HOUR < to; h++) {
      const overlap = Math.min(to, start + (h + 1) * HOUR) - Math.max(from, start + h * HOUR);
      if (overlap > 0) sums[h].set(c.teamId, (sums[h].get(c.teamId) ?? 0) + (c.dam * overlap) / (to - from));
    }
  }

  // Heures des relevés par équipe, pour savoir quand une heure est complète.
  const readings = new Map<Id, number[]>();
  for (const a of race.effective) {
    if (a.kind !== 'reading' || a.voided) continue;
    const list = readings.get(a.teamId) ?? [];
    list.push(a.at);
    readings.set(a.teamId, list);
  }
  const running = active.filter((t) => (readings.get(t.id)?.length ?? 0) > 0);

  const board = (h: number): HourBoard => ({
    hour: h + 1,
    rows: active
      .map((t) => ({ teamId: t.id, dam: Math.round(sums[h].get(t.id) ?? 0), sort: t.sort }))
      .sort((a, b) => b.dam - a.dam || a.sort - b.sort)
      .map(({ teamId, dam }) => ({ teamId, dam })),
  });

  const elapsed = Math.min(now, race.endAt) - start;
  const done: (HourBoard & { settledAt: number | null })[] = [];
  const wins: Record<Id, number> = {};
  for (let h = 0; h < count && start + (h + 1) * HOUR <= Math.min(now, race.endAt); h++) {
    const end = start + (h + 1) * HOUR;
    let settledAt: number | null = running.length > 0 ? 0 : null;
    for (const t of running) {
      const first = (readings.get(t.id) as number[]).find((at) => at >= end);
      if (first === undefined) {
        settledAt = null;
        break;
      }
      settledAt = Math.max(settledAt as number, first);
    }
    const b = board(h);
    done.push({ ...b, settledAt });
    if (settledAt !== null && b.rows[0] && b.rows[0].dam > 0) wins[b.rows[0].teamId] = (wins[b.rows[0].teamId] ?? 0) + 1;
  }
  const current = now < race.endAt && elapsed >= 0 ? board(Math.min(count - 1, Math.floor(elapsed / HOUR))) : null;
  return { current, done, wins };
}

export type PickHint = {
  runMs: number;
  minMs: number;
  /** « notRun » : pas encore couru. « short » : sous son temps minimum. « ok » : minimum atteint. */
  state: 'notRun' | 'short' | 'ok';
  /** Depuis quand il est descendu du tapis. `null` : jamais couru, ou sur le tapis. */
  restMs: number | null;
  suggested: boolean;
};

/** Repos en dessous duquel on ne propose pas un coureur, s'il y a mieux. */
export const MIN_REST_MS = 10 * 60_000;

/**
 * Aide au choix du prochain coureur, pour l'arbitre : temps couru par chacun et une suggestion, celui qui
 * a le moins couru parmi ceux qui ne sont pas sur le tapis, en laissant souffler qui vient de descendre.
 */
export function pickHints(settings: Settings, race: Race, runners: Runner[], teamId: Id, now: number): Map<Id, PickHint> | null {
  const T = race.teams[teamId];
  if (!T || race.startedAt === null) return null;
  const list = runners.filter((r) => r.teamId === teamId && !r.archived).sort((a, b) => a.sort - b.sort);
  const minMs = minRunMs(settings, list.length);
  const run = new Map<Id, { runMs: number; stints: number; lastEnd: number | null }>();
  for (const r of list) run.set(r.id, { runMs: 0, stints: 0, lastEnd: null });
  for (const s of T.stints) {
    const x = run.get(s.runnerId);
    if (!x) continue;
    x.runMs += s.runMs;
    x.stints += 1;
    if (s.endAt !== null) x.lastEnd = Math.max(x.lastEnd ?? 0, s.endAt);
  }
  const out = new Map<Id, PickHint>();
  for (const r of list) {
    const x = run.get(r.id)!;
    const onNow = r.id === T.currentRunnerId;
    out.set(r.id, {
      runMs: x.runMs, minMs,
      state: x.stints === 0 ? 'notRun' : x.runMs < minMs ? 'short' : 'ok',
      restMs: onNow || x.lastEnd === null ? null : Math.max(0, now - x.lastEnd),
      suggested: false,
    });
  }
  const candidates = list.filter((r) => r.id !== T.currentRunnerId);
  const rested = candidates.filter((r) => { const h = out.get(r.id)!; return h.restMs === null || h.restMs >= MIN_REST_MS; });
  const pool = rested.length > 0 ? rested : candidates;
  const best = [...pool].sort((a, b) => out.get(a.id)!.runMs - out.get(b.id)!.runMs || a.sort - b.sort)[0];
  if (best) out.get(best.id)!.suggested = true;
  return out;
}
