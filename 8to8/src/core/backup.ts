import { covers } from './referees';
import { createHash, timingSafeEqual } from 'node:crypto';
import { publishCuts } from './publish';
import { computeRace, type Race } from './race';
import { ROUND_EARLY_MS, roundAt } from './rounds';
import { minRunMs, ranking } from './stats';
import { formatClock } from './time';
import type { Action, Id, RaceData } from './types';

/**
 * Copie de secours pour le Google Sheet : le journal mis en forme tapis par tapis.
 * Lecture seule. Aucune donnée personnelle hors prénom, nom et dossard.
 */
export type BackupRound = { k: number; due: string; hour: number; time: string; display: number | null; adjust: number; runner: string; by: string; status: '' | 'publié' | 'en attente' | 'douteux' | 'annulé'; photo: string };
export type BackupStint = { runner: string; bib: string; start: string; startDisplay: number | null; end: string; endDisplay: number | null; adjust: number; km: number; minutes: number; current: boolean };
export type BackupRunner = { name: string; bib: string; minMinutes: number };
export type BackupTeam = { id: string; name: string; treadmill: number; color: string; referees: string; rank: number; totalKm: number; gapKm: number; currentRunner: string; since: string; sinceLastRoundKm: number; rounds: BackupRound[]; stints: BackupStint[]; runners: BackupRunner[] };
export type Backup = { generatedAt: number; clock: string; status: Race['status']; start: string; end: string; roundMin: number; teams: BackupTeam[] };

type Reading = Action & { kind: 'reading' };

const MIN = 60_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const km = (dam: number) => r2(dam / 100);
const hm = (epoch: number) => formatClock(epoch).slice(0, 5);

/**
 * Un nom qui commence comme une formule (« =… », « +… ») serait exécuté par Google Sheets :
 * on le désamorce par une apostrophe, invisible dans la feuille.
 */
function defuse<V>(v: V): V {
  if (typeof v === 'string') return (/^[=+\-@]/.test(v) ? `'${v}` : v) as V;
  if (Array.isArray(v)) return v.map(defuse) as V;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, defuse(x)])) as V;
  return v;
}

export function buildBackup(data: RaceData, now: number, origin: string): Backup {
  const s = data.settings;
  const race = computeRace(s, data.teams, data.actions, now);
  const ranks = new Map(ranking(race, data.teams).map((r) => [r.teamId, r]));
  const cuts = publishCuts(data.actions);
  const proofs = new Set(data.proofs.map((p) => p.actionId));
  const refName = new Map(data.referees.map((r) => [r.id, r.name]));
  const runners = data.runners.filter((r) => !r.archived);
  const runnerById = new Map(data.runners.map((r) => [r.id, r]));
  const nameOf = (id: Id | null | undefined) => {
    const r = id ? runnerById.get(id) : undefined;
    return r ? `${r.firstName} ${r.lastName}`.trim() : '';
  };
  const readings = race.effective.filter((a): a is typeof a & Reading => a.kind === 'reading' && !a.voided);
  const voided = race.effective.filter((a): a is typeof a & Reading => a.kind === 'reading' && a.voided);
  const byId = new Map(readings.map((a) => [a.id, a]));
  const roundCount = Math.round((s.endAt - s.startAt) / (Math.max(1, s.roundMin) * MIN));
  const perHour = Math.max(1, Math.round(60 / Math.max(1, s.roundMin)));

  const teams = data.teams
    .filter((t) => !t.archived)
    .sort((a, b) => a.treadmill - b.treadmill || a.sort - b.sort)
    .map((t): BackupTeam => {
      const tr = race.teams[t.id];
      const anomalies = new Set((tr?.anomalies ?? []).map((x) => x.actionId));
      const credits = race.credits.filter((c) => c.teamId === t.id);
      const mine = readings.filter((a) => a.teamId === t.id);
      const mineVoided = voided.filter((a) => a.teamId === t.id);
      const creditBetween = (from: number, to: number) => credits.filter((c) => c.at > from && c.at <= to).reduce((sum, c) => sum + c.dam, 0);

      let prev: Reading | null = null;
      const rounds: BackupRound[] = [];
      for (let k = 0; k <= roundCount; k++) {
        const lo = k === 0 ? -Infinity : roundAt(s, k) - ROUND_EARLY_MS;
        const hi = roundAt(s, k + 1) - ROUND_EARLY_MS;
        const inWindow = mine.filter((a) => a.at >= lo && a.at < hi);
        // Le premier relevé de la fenêtre est celui du tour ; un relais saisi ensuite ne le remplace pas.
        const r = inWindow[0] ?? null;
        const row: BackupRound = {
          k, due: k === 0 ? 'Départ' : hm(roundAt(s, k)), hour: k === 0 ? 0 : Math.ceil(k / perHour),
          time: '', display: null, adjust: 0, runner: '', by: '', status: '', photo: '',
        };
        if (r) {
          row.time = formatClock(r.at);
          row.display = km(r.dam);
          // La feuille calcule « km ajoutés » = chiffre − chiffre précédent + ajustement ; sur le premier tour
          // rempli, km ajoutés = ajustement. Ainsi la somme de la colonne retombe toujours sur le total de l'app.
          row.adjust = prev
            ? r2(km(creditBetween(prev.at, r.at)) - (km(r.dam) - km(prev.dam)))
            : r2(km(creditBetween(-Infinity, r.at)));
          row.runner = nameOf(r.runnerId);
          row.by = r.actor === 'admin' ? 'Organisateur' : (r.refereeId && refName.get(r.refereeId)) || 'Arbitre';
          row.status = anomalies.has(r.id) ? 'douteux' : r.seq <= (cuts[t.id] ?? 0) ? 'publié' : 'en attente';
          row.photo = proofs.has(r.id) ? `${origin}/preuve/${r.id}` : '';
          prev = r;
        } else {
          // Tour sans relevé valable mais avec un relevé annulé : on en garde la trace, sans chiffre
          // (la colonne « chiffre tapis » reste vide, les formules l'ignorent).
          const v = mineVoided.find((a) => a.at >= lo && a.at < hi);
          if (v) {
            row.time = formatClock(v.at);
            row.runner = nameOf(v.runnerId);
            row.by = v.actor === 'admin' ? 'Organisateur' : (v.refereeId && refName.get(v.refereeId)) || 'Arbitre';
            row.status = 'annulé';
          }
        }
        rounds.push(row);
      }

      const stintsRaw = tr?.stints ?? [];
      const displayOf = (id: Id) => {
        const a = byId.get(id);
        return a ? km(a.dam) : null;
      };
      const stints = stintsRaw.map((st, i): BackupStint => {
        const current = st.endAt === null;
        const startDisplay = displayOf(st.openingActionId);
        const next = stintsRaw[i + 1];
        const endDisplay = next ? displayOf(next.openingActionId) : tr?.lastDam != null ? km(tr.lastDam) : null;
        const rn = runnerById.get(st.runnerId);
        return {
          runner: nameOf(st.runnerId), bib: rn?.bib ?? '',
          start: formatClock(st.startAt), startDisplay,
          end: st.endAt === null ? '' : formatClock(st.endAt), endDisplay,
          adjust: startDisplay !== null && endDisplay !== null ? r2(km(st.dam) - (endDisplay - startDisplay)) : 0,
          km: km(st.dam), minutes: Math.round((st.runMs / MIN) * 10) / 10, current,
        };
      });

      const lastFilled = prev as Reading | null;
      const sinceDam = credits.filter((c) => !lastFilled || c.at > lastFilled.at).reduce((sum, c) => sum + c.dam, 0);
      const teamRunners = runners.filter((r) => r.teamId === t.id).sort((a, b) => a.sort - b.sort);
      const minMinutes = Math.round(minRunMs(s, teamRunners.length) / MIN);
      const rank = ranks.get(t.id);

      return {
        id: t.id, name: t.name, treadmill: t.treadmill, color: t.color,
        referees: data.referees.filter((r) => covers(r, t.id) && r.active).sort((a, b) => Number(r0(a, t.id)) - Number(r0(b, t.id)) || a.sort - b.sort).map((r) => (r.teamId === t.id ? r.name : `${r.name} (secours)`)).join(', '),
        rank: rank?.rank ?? 0, totalKm: km(tr?.totalDam ?? 0), gapKm: km(rank?.gapDam ?? 0),
        currentRunner: nameOf(tr?.currentRunnerId), since: tr?.currentSince != null ? formatClock(tr.currentSince) : '',
        sinceLastRoundKm: km(sinceDam), rounds, stints,
        runners: teamRunners.map((r) => ({ name: `${r.firstName} ${r.lastName}`.trim(), bib: r.bib, minMinutes })),
      };
    });

  return { generatedAt: now, clock: formatClock(now), status: race.status, start: hm(s.startAt), end: hm(s.endAt), roundMin: s.roundMin, teams: defuse(teams) };
}

/** Clé de la sauvegarde : une variable d'environnement de moins de 24 caractères compte comme absente. */
export function backupKeyOk(given: string | null, expected: string | undefined): 'ok' | 'unset' | 'bad' {
  if (!expected || expected.length < 24) return 'unset';
  if (!given) return 'bad';
  const h = (x: string) => createHash('sha256').update(x).digest();
  return timingSafeEqual(h(given), h(expected)) ? 'ok' : 'bad';
}

/** Le titulaire d'un tapis avant ses secours. */
const r0 = (r: { teamId: string }, teamId: string) => r.teamId !== teamId;
