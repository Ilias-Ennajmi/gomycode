import { validateRunner, validateTeam } from './validate';
import type { Id, Runner, Settings, Team } from './types';

/**
 * Import des équipes et des coureurs depuis un tableur : on colle les cellules copiées dans
 * Google Sheets ou Excel (séparées par des tabulations), ou un fichier CSV (virgules ou points-virgules).
 * Tout est vérifié avant d'écrire quoi que ce soit : une seule erreur, et rien n'est importé.
 */

export type Column = 'team' | 'treadmill' | 'firstName' | 'lastName' | 'fullName' | 'bib' | 'phone' | 'size' | 'captain';

/** Intitulés reconnus, déjà sans accents ni espaces, en minuscules. */
const ALIASES: Record<Column, string[]> = {
  team: ['equipe', 'team', 'nomequipe', 'nomdelequipe', 'teamname'],
  treadmill: ['tapis', 'treadmill', 'numerotapis', 'ntapis', 'notapis', 'numerodutapis'],
  firstName: ['prenom', 'firstname', 'prenoms'],
  lastName: ['nom', 'lastname', 'nomdefamille', 'surname'],
  fullName: ['nomcomplet', 'coureur', 'participant', 'fullname', 'runner'],
  bib: ['dossard', 'bib', 'numerodossard', 'ndossard'],
  phone: ['telephone', 'tel', 'phone', 'mobile', 'portable', 'whatsapp', 'gsm', 'numerodetelephone'],
  size: ['taille', 'size', 'tshirt', 'tailletshirt'],
  captain: ['capitaine', 'captain'],
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const key = (s: string) => norm(s);

export type ImportRow = {
  /** Numéro de ligne dans le tableur, en-tête compris : celui que l'organisateur voit. */
  line: number;
  team: string;
  treadmill: string;
  firstName: string;
  lastName: string;
  bib: string;
  phone: string;
  size: string;
  captain: string;
};

export type ImportIssue = { line: number; message: string };

/** Découpe un texte CSV ou TSV en lignes de cellules, guillemets compris. */
export function splitCells(text: string): string[][] {
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const first = clean.split('\n').find((l) => l.trim() !== '') ?? '';
  const sep = first.includes('\t') ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

export const IMPORT_MESSAGES = {
  empty: 'Rien à importer : collez les lignes du tableur, en-tête compris.',
  header: "En-tête non reconnu. Il faut au moins les colonnes Équipe, Prénom et Nom (ou Nom complet).",
  noTeam: "Nom d'équipe manquant.",
  noName: 'Prénom et nom obligatoires.',
  treadmill: 'Numéro de tapis invalide (1 à 99).',
  treadmillConflict: (team: string, a: string, b: string) => `L'équipe ${team} a deux numéros de tapis : ${a} et ${b}.`,
  treadmillTaken: (n: number, team: string) => `Le tapis ${n} est déjà celui de l'équipe ${team}.`,
};
const M = IMPORT_MESSAGES;

/** Lit l'en-tête puis chaque ligne. Les lignes vides sont ignorées. */
export function parseSheet(text: string): { rows: ImportRow[]; issues: ImportIssue[]; columns: Column[] } {
  const all = splitCells(text);
  const firstIdx = all.findIndex((r) => r.some((c) => c.trim() !== ''));
  if (firstIdx < 0) return { rows: [], issues: [{ line: 0, message: M.empty }], columns: [] };
  const header = all[firstIdx].map(key);
  const index = {} as Partial<Record<Column, number>>;
  for (const col of Object.keys(ALIASES) as Column[]) {
    const i = header.findIndex((h) => ALIASES[col].includes(h));
    if (i >= 0) index[col] = i;
  }
  const columns = (Object.keys(index) as Column[]);
  const hasNames = (index.firstName !== undefined && index.lastName !== undefined) || index.fullName !== undefined;
  if (index.team === undefined || !hasNames) return { rows: [], issues: [{ line: firstIdx + 1, message: M.header }], columns };

  const rows: ImportRow[] = [];
  for (let i = firstIdx + 1; i < all.length; i++) {
    const cells = all[i];
    if (cells.every((c) => c.trim() === '')) continue;
    const get = (c: Column) => (index[c] === undefined ? '' : (cells[index[c] as number] ?? '').trim().replace(/\s+/g, ' '));
    let firstName = get('firstName');
    let lastName = get('lastName');
    if ((!firstName || !lastName) && index.fullName !== undefined) {
      const full = get('fullName');
      const cut = full.indexOf(' ');
      firstName = cut > 0 ? full.slice(0, cut) : full;
      lastName = cut > 0 ? full.slice(cut + 1) : '';
    }
    rows.push({
      line: i + 1, team: get('team'), treadmill: get('treadmill'), firstName, lastName,
      bib: get('bib'), phone: get('phone'), size: get('size'), captain: get('captain'),
    });
  }
  if (rows.length === 0) return { rows, issues: [{ line: 0, message: M.empty }], columns };
  return { rows, issues: [], columns };
}

export type RowPlan = ImportRow & { status: 'new' | 'update' | 'error'; message?: string; teamIsNew: boolean };

export type ImportPlan = {
  rows: RowPlan[];
  issues: ImportIssue[];
  /** À enregistrer, dans l'ordre : d'abord les équipes, puis les coureurs. Vide s'il y a la moindre erreur. */
  teams: Team[];
  runners: Runner[];
  counts: { newTeams: number; newRunners: number; updatedRunners: number };
};

/**
 * Rapproche les lignes des équipes et coureurs déjà saisis. Une équipe est reconnue à son nom,
 * un coureur à son prénom et son nom dans la même équipe : réimporter le même tableau met à jour au lieu de doubler.
 */
export function planImport(
  text: string,
  existing: { teams: Team[]; runners: Runner[]; settings: Settings },
  makeId: () => Id,
  palette: readonly string[],
): ImportPlan {
  const parsed = parseSheet(text);
  const empty = { newTeams: 0, newRunners: 0, updatedRunners: 0 };
  if (parsed.issues.length > 0) return { rows: [], issues: parsed.issues, teams: [], runners: [], counts: empty };

  const issues: ImportIssue[] = [];
  const teams = existing.teams.filter((t) => !t.archived);
  const byName = new Map(teams.map((t) => [key(t.name), t]));
  const newTeams = new Map<string, Team>();
  const wanted = new Map<string, { treadmill: string; line: number }>();
  const rowErr = new Map<number, string>();
  const teamFailed = new Map<string, string>();

  // Équipes d'abord : un numéro de tapis par équipe, et pas celui d'une autre.
  for (const r of parsed.rows) {
    if (!r.team) { rowErr.set(r.line, M.noTeam); continue; }
    const k = key(r.team);
    const prev = wanted.get(k);
    if (r.treadmill && prev?.treadmill && prev.treadmill !== r.treadmill) rowErr.set(r.line, M.treadmillConflict(r.team, prev.treadmill, r.treadmill));
    else if (!prev || (!prev.treadmill && r.treadmill)) wanted.set(k, { treadmill: r.treadmill, line: r.line });
  }
  const usedColors = new Set(teams.map((t) => t.color));
  const usedTreadmills = new Map(teams.map((t) => [t.treadmill, t]));
  for (const [k, w] of wanted) {
    if (byName.has(k)) continue;
    const name = parsed.rows.find((r) => key(r.team) === k)!.team;
    let treadmill: number;
    if (w.treadmill) {
      treadmill = /^\d{1,2}$/.test(w.treadmill) ? Number(w.treadmill) : NaN;
      if (!(treadmill >= 1 && treadmill <= 99)) { teamFailed.set(k, M.treadmill); continue; }
      const other = usedTreadmills.get(treadmill);
      if (other) { teamFailed.set(k, M.treadmillTaken(treadmill, other.name)); continue; }
    } else {
      treadmill = 1;
      while (usedTreadmills.has(treadmill)) treadmill++;
    }
    const color = palette.find((c) => !usedColors.has(c)) ?? palette[newTeams.size % palette.length];
    const captain = parsed.rows.find((r) => key(r.team) === k && r.captain)?.captain ?? '';
    const t = validateTeam({ id: makeId(), name, color, treadmill, captain, logoId: null, sort: teams.length + newTeams.size });
    if ('error' in t) { teamFailed.set(k, t.error); continue; }
    usedColors.add(color);
    usedTreadmills.set(treadmill, t);
    newTeams.set(k, t);
  }

  // Puis les coureurs, vérifiés un par un contre ceux déjà là et ceux importés juste avant.
  let pool: Runner[] = [...existing.runners];
  const touched = new Map<Id, Runner>();
  const rows: RowPlan[] = [];
  const counts = { newTeams: newTeams.size, newRunners: 0, updatedRunners: 0 };
  for (const r of parsed.rows) {
    const team = byName.get(key(r.team)) ?? newTeams.get(key(r.team));
    const teamIsNew = newTeams.has(key(r.team));
    const pre = rowErr.get(r.line) ?? (!team ? (teamFailed.get(key(r.team)) ?? M.noTeam) : !r.firstName || !r.lastName ? M.noName : null);
    if (pre || !team) {
      rows.push({ ...r, status: 'error', message: pre ?? M.noTeam, teamIsNew });
      continue;
    }
    const same = pool.find((x) => !x.archived && x.teamId === team.id && key(x.firstName) === key(r.firstName) && key(x.lastName) === key(r.lastName));
    const sort = same?.sort ?? pool.filter((x) => x.teamId === team.id).reduce((n, x) => Math.max(n, x.sort + 1), 0);
    const v = validateRunner(
      {
        id: same?.id ?? makeId(), teamId: team.id, firstName: same?.firstName ?? r.firstName, lastName: same?.lastName ?? r.lastName,
        bib: r.bib || same?.bib || '', phone: r.phone || same?.phone || '', size: r.size || same?.size || '',
        photoId: same?.photoId ?? null, sort,
      },
      pool, existing.settings,
    );
    if ('error' in v) {
      rows.push({ ...r, status: 'error', message: v.error, teamIsNew });
      continue;
    }
    pool = [...pool.filter((x) => x.id !== v.id), v];
    if (same) {
      if (!touched.has(v.id) && existing.runners.some((x) => x.id === v.id)) counts.updatedRunners++;
    } else counts.newRunners++;
    touched.set(v.id, v);
    rows.push({ ...r, status: same ? 'update' : 'new', teamIsNew });
  }

  for (const row of rows) if (row.status === 'error') issues.push({ line: row.line, message: row.message ?? '' });
  const ok = issues.length === 0;
  return { rows, issues, teams: ok ? [...newTeams.values()] : [], runners: ok ? [...touched.values()] : [], counts };
}
