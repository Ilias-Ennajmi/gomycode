import type { Race } from './race';
import type { RoundRow } from './rounds';
import { minStintMs, shortStints, type BalanceFlag } from './stats';
import { formatHm, formatMinSec } from './km';
import { formatClock } from './time';
import type { Id, Runner, Settings, Team } from './types';

export type AlarmItem = {
  /** Stable tant que la cause dure : une alarme déjà vue ne resonne pas. */
  key: string;
  kind: 'quiet' | 'doubt' | 'shortStint' | BalanceFlag['kind'];
  teamId: Id;
  text: string;
};

/** Marge après un tour avant de crier au tapis silencieux : l'arbitre a le temps de saisir. */
export const QUIET_GRACE_MS = 5 * 60_000;

export const ALARM_TEXT = {
  quiet: (team: string, min: number) => `${team} : aucun relevé depuis ${min} min`,
  doubt: (team: string) => `${team} : chiffre douteux à vérifier avant publication`,
  notRun: (team: string, runner: string) => `${team} : ${runner} n'a pas encore couru`,
  underMin: (team: string, runner: string) => `${team} : ${runner} ne peut plus atteindre son temps minimum`,
  shortStint: (team: string, runner: string, ran: string, at: string, min: number) => `${team} : ${runner} n'a couru que ${ran} à ${at} (minimum ${min} min par passage)`,
  endShort: (team: string, runner: string, missing: string) => `${team} : ${runner} doit encore courir ${missing} pour atteindre son minimum`,
};

/**
 * Ce qui demande l'organisateur tout de suite. Rien avant le départ ni après la fin, et rien pour un tapis en pause.
 */
export function alarmItems(
  settings: Settings, race: Race, teams: Team[], runners: Runner[], rows: RoundRow[], flags: BalanceFlag[], now: number,
): AlarmItem[] {
  if (race.status !== 'running') return [];
  const out: AlarmItem[] = [];
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const quietAfter = settings.roundMin * 60_000 + QUIET_GRACE_MS;
  for (const t of teams) {
    if (t.archived) continue;
    const T = race.teams[t.id];
    if (!T || T.paused) continue;
    const since = T.lastReadingAt ?? race.startedAt;
    if (since !== null && now - since > quietAfter) {
      // La clé change à chaque nouveau relevé : un tapis qui se tait de nouveau resonne.
      out.push({ key: `quiet:${t.id}:${since}`, kind: 'quiet', teamId: t.id, text: ALARM_TEXT.quiet(t.name, Math.floor((now - since) / 60_000)) });
    }
  }
  for (const r of rows) {
    if (r.anomalies.length > 0 && r.lastPending) {
      out.push({ key: `doubt:${r.lastPending.id}`, kind: 'doubt', teamId: r.teamId, text: ALARM_TEXT.doubt(teamName.get(r.teamId) ?? '') });
    }
  }
  const who = new Map(runners.map((r) => [r.id, `${r.firstName} ${r.lastName}`]));
  for (const f of flags) {
    const team = teamName.get(f.teamId) ?? '';
    const name = who.get(f.runnerId) ?? '';
    out.push({ key: `${f.kind}:${f.runnerId}`, kind: f.kind, teamId: f.teamId, text: f.kind === 'notRun' ? ALARM_TEXT.notRun(team, name) : f.kind === 'endShort' ? ALARM_TEXT.endShort(team, name, formatHm(f.missingMs)) : ALARM_TEXT.underMin(team, name) });
  }
  // Relais terminés avant le minimum par passage : ils comptent, l'organisateur décide s'il faut réagir.
  const minMin = Math.ceil(minStintMs(settings) / 60_000);
  for (const st of shortStints(settings, race)) {
    out.push({
      key: `short:${st.teamId}:${st.startAt}`, kind: 'shortStint', teamId: st.teamId,
      text: ALARM_TEXT.shortStint(teamName.get(st.teamId) ?? '', who.get(st.runnerId) ?? '', formatMinSec(st.runMs), formatClock(st.endAt).slice(0, 5), minMin),
    });
  }
  return out;
}
