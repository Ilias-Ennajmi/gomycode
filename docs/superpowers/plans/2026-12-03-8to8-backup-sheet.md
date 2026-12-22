# Google Sheet de secours — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Google Sheet in Ilias's Drive, rewritten every minute from the app, with one tab per treadmill and a dashboard, usable by hand if the app falls.

**Architecture:** A pure function `buildBackup(data, now, origin)` turns the race journal into a sheet-shaped JSON; a key-protected, read-only route `GET /api/backup` serves it. An Apps Script file (`scripts/backup-sheet.gs`) pasted into the sheet builds the layout once (`setup`) and refreshes raw values every minute (`sync`); every derived number in the sheet is a formula so manual entry keeps working.

**Tech Stack:** Next.js 16 route handler, TypeScript strict, vitest; Google Apps Script (V8, plain JS); Vercel env + deploy via MCP; Google Drive connector to create the file.

**Spec:** `docs/superpowers/specs/2026-12-03-8to8-backup-sheet-design.md`

## Global Constraints

- All sheet text in French. Times in Casablanca time via `formatClock` (`HH:MM:SS`; rounds use `HH:MM`).
- Distances in km with 2 decimals (`dam / 100`), durations in minutes with 1 decimal.
- No phone numbers or sizes in the JSON. Runner = `Prénom Nom`, plus bib.
- `/api/backup` must not write anything (no `runAutoPublish`, no store writes). `Cache-Control: no-store`.
- Key: env `BACKUP_KEY` (≥ 24 chars), header `x-backup-key`, constant-time compare; missing env → 503, wrong/missing header → 401.
- The secret never appears in a sheet cell; Apps Script keeps it in Script Properties.
- `sync` never writes when the response is not 200, not JSON, or has `teams.length === 0`.
- Read `8to8/AGENTS.md` before touching Next code. Commit trailer per session reminder. Deploy by 16 Dec at the latest.

## Review Focus

1. **Treadmill reset mid-race** (reading with `reset: true`): the round's « km ajoutés » formula must still equal the app's credited distance → `adjust` column carries the difference. Test in Task 1.
2. **Round with no reading**: row present with empty display, formula yields empty, total unaffected; next round's formula must diff against the last non-empty display, not the empty one. Test in Task 1 (JSON) and Task 3 (formula text).
3. **Voided / edited readings**: a voided reading never fills a round; an edited one shows the edited value with status from its own anomalies/publication. Test in Task 1.
4. **Race not started / empty teams**: `buildBackup` returns 49 empty round rows per team and `status: 'before'`; a sheet with zero teams is never written. Test in Tasks 1 and 3.
5. **Wrong key or unset env**: 401 / 503, body has no data. Test in Task 2.

---

### Task 1: `buildBackup` — journal → sheet-shaped JSON

**Files:**
- Create: `8to8/src/core/backup.ts`
- Test: `8to8/tests/backup.test.ts` (uses `tests/helpers.ts`: `settings`, `team`, `runner`, `maker`, `T0`, `MIN`)

**Interfaces:**
- Produces:
```ts
export type BackupRound = { k: number; due: string; hour: number; time: string; display: number | null; adjust: number; runner: string; by: string; status: '' | 'publié' | 'en attente' | 'douteux'; photo: string };
export type BackupStint = { runner: string; bib: string; start: string; startDisplay: number | null; end: string; endDisplay: number | null; adjust: number; km: number; minutes: number; current: boolean };
export type BackupRunner = { name: string; bib: string; minMinutes: number };
export type BackupTeam = { id: string; name: string; treadmill: number; color: string; referees: string; rank: number; totalKm: number; gapKm: number; currentRunner: string; since: string; sinceLastRoundKm: number; rounds: BackupRound[]; stints: BackupStint[]; runners: BackupRunner[] };
export type Backup = { generatedAt: number; clock: string; status: Race['status']; start: string; end: string; roundMin: number; teams: BackupTeam[] };
export function buildBackup(data: RaceData, now: number, origin: string): Backup;
```

Rules the implementation must follow:
- Teams: non-archived, sorted by `treadmill`. `rank/totalKm/gapKm` from `ranking(computeRace(...))` on the **full** journal (not the published view).
- Rounds: `k = 0 … N` with `N = round((endAt − startAt) / roundMin min)` (49 rows for the event). Row 0 `due` = `Départ`; row k's reading = the latest non-voided effective reading of that team with `at` in `[roundAt(k) − ROUND_EARLY_MS, roundAt(k+1) − ROUND_EARLY_MS)` (row 0 window starts at −∞). `hour = k === 0 ? 0 : ceil(k / (60 / roundMin))`.
- `adjust` (km) for a filled row = (sum of `race.credits` for the team with `prevAt < c.at ≤ thisAt`) − (display − prevDisplay), where `prev` is the previous filled row; first filled row → 0. Round to 2 decimals.
- `status`: `douteux` if the reading's id is in the team's `anomalies`; else `publié` if `seq ≤ publishCuts(actions)[teamId]`; else `en attente`. Empty row → `''`.
- `by` = referee name (from `refereeId`) or `Organisateur` when `actor === 'admin'`, else `Arbitre`. `photo` = `${origin}/preuve/${actionId}` when a proof exists for it, else `''`.
- Stints from `race.teams[id].stints`: `startDisplay` = display of the reading `openingActionId`; `endDisplay` = display of the next stint's opening reading, or for the current stint the team's `lastDam`; `adjust = round2(stint.dam/100 − (endDisplay − startDisplay))`.
- `sinceLastRoundKm` = credits of the team strictly after the last filled round's reading time.
- `runners`: non-archived runners of the team, sorted by `sort`, `minMinutes = minRunMs(settings, count) / 60000` rounded to 1 decimal.

- [ ] **Step 1: Write failing tests** in `tests/backup.test.ts`:
  - `49 round rows per team, empty before start` — `buildBackup` with no actions → `teams[0].rounds.length === 49`, `rounds[0].due === 'Départ'`, all `display === null`, `status === 'before'`.
  - `fills rounds and keeps the last-non-empty diff` — start + baseline 0 at T0, readings at T0+15min (2.50 km), none at 30, T0+45min (7.00) → `rounds[1].display === 2.5`, `rounds[2].display === null`, `rounds[3].display === 7`, `rounds[3].adjust === 0`.
  - `reset carries the difference in adjust` — readings 10.00 at +15, then at +30 a reset reading `{ dam: 150, reset: true, damBeforeReset: 1200 }` → `rounds[2].display === 1.5` and `rounds[2].display − rounds[1].display + rounds[2].adjust` equals credited km for that window (3.50).
  - `voided reading never fills a round` — reading at +15 then void of it → `rounds[1].display === null`.
  - `status publié / en attente / douteux` — publish action with `upTo` covering the first reading → `publié`; a later one → `en attente`; a reading flagged by a `jump` anomaly → `douteux`.
  - `stints and current runner` — relay at +20 to runner r2 → two stints, first `endDisplay` = display of the relay reading, second `current === true`, `currentRunner === 'r2 Test'`.
  - `no phone in output` — `JSON.stringify(backup)` does not contain `0600000000`.
- [ ] **Step 2:** `npx vitest run tests/backup.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `buildBackup` in `src/core/backup.ts` per the rules above (reuse `computeRace`, `ranking`, `publishCuts`, `roundAt`, `ROUND_EARLY_MS`, `minRunMs`, `formatClock`).
- [ ] **Step 4:** `npx vitest run tests/backup.test.ts` → PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5:** Commit `Backup sheet: journal to sheet-shaped JSON`.

### Task 2: `GET /api/backup`

**Files:**
- Create: `8to8/src/app/api/backup/route.ts`
- Modify: `8to8/src/core/backup.ts` (add `backupKeyOk`)
- Test: `8to8/tests/backup.test.ts`

**Interfaces:**
- Consumes: `buildBackup` (Task 1), `getStore()`.
- Produces: `export function backupKeyOk(given: string | null, expected: string | undefined): 'ok' | 'unset' | 'bad'` and the route: 200 JSON `Backup`, 401 `{ error: 'Clé invalide' }`, 503 `{ error: 'Sauvegarde non configurée' }`, all `Cache-Control: no-store`. `origin` = `new URL(req.url).origin`.

- [ ] **Step 1: Failing tests:** `backupKeyOk(null, 'x'.repeat(24)) === 'bad'`, `backupKeyOk('y'.repeat(24), 'x'.repeat(24)) === 'bad'`, `backupKeyOk('k', undefined) === 'unset'`, `backupKeyOk('short', 'short') === 'unset'` (env shorter than 24 counts as unset), matching 24+ chars → `'ok'`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** Implement `backupKeyOk` (SHA-256 both sides then `timingSafeEqual`) and the route (`export const dynamic = 'force-dynamic'`; `store.load()` only).
- [ ] **Step 4:** tests PASS; `npm run build` OK; local check with `E8TO8_STORE=memory BACKUP_KEY=… npm run dev`: `curl -H "x-backup-key: …" localhost:3000/api/backup` → 200 JSON with 6 teams; without header → 401.
- [ ] **Step 5:** Commit `Backup sheet: protected read-only /api/backup`.

### Task 3: Apps Script for the sheet

**Files:**
- Create: `8to8/scripts/backup-sheet.gs`
- Test: `8to8/tests/backup-sheet.test.ts` (loads the `.gs` with `node:vm`, calls its pure functions)

**Interfaces:**
- Consumes: the `Backup` JSON (Task 2).
- Produces (pure, no Google APIs): `teamTabName(t)` → `` `Tapis ${t.treadmill} · ${t.name}` `` cut to 30 chars; `roundValues(t)` → 2-D array for table 1 raw columns `[due, time, display, adjust, runner, by, status, photo, hour]`; `stintValues(t)` → `[runner, bib, start, startDisplay, end, endDisplay, adjust]`; `runnerValues(t)` → `[name, bib, minMinutes]`; `addedKmFormula(row)` → the A1 formula for « km ajoutés » on that row; `isUsable(json)` → boolean.
- Google layer: `setup()` (asks URL and key with `Browser.inputBox`, stores them in `PropertiesService.getScriptProperties()`, builds tabs, headers, colours `#000064` / `#ffe600`, formulas, chart, the « Synchro automatique » checkbox on the dashboard, spreadsheet recalculation `ON_CHANGE_AND_MINUTE`, one `everyMinutes(1)` trigger on `sync`, removing old triggers first), `sync()`, `hourlyCopy_()` (called by `sync` when the minute is 0: copies the file into Drive folder `8to8 sauvegardes`).

Layout per treadmill tab (rows start at 6; rows 1–4 header and banner):
- A–K table 1 « Tours de 15 min »: Tour (due), Heure saisie, Chiffre tapis, Ajustement, **Km ajoutés (formula)**, Coureur, Saisi par, Statut, Photo, Heure n° (hidden), **Cumul (formula)**. Conditional format: row red when Tour ≠ `Départ`, due time passed (`now` > due) and Chiffre tapis empty; Statut `douteux` orange, `en attente` yellow.
- M–T table 2 « Relais »: Coureur, Dossard, Début, Chiffre début, Fin, Chiffre fin, Ajustement, **Km (formula `=IF(R="", "", R−P+S)`)**, **Durée min (formula from Début/Fin, empty Fin = now)**.
- V–Z table 3 « Par coureur »: Coureur, Dossard, Minimum (min), **Km (SUMIF on table 2)**, **Temps (SUMIF)**, **Relais (COUNTIF)**, **Sous le minimum (formula)**.
- Header cells: team name, treadmill, referees, **Total km (formula = SUM(Km ajoutés) + sinceLastRoundKm cell)**, coureur en cours.
- Banner row 1 (all tabs): `lastSync` epoch value in a hidden cell; formula shows « Mis à jour à HH:MM · il y a N min », red background via conditional format when `NOW() − lastSync > 3/1440`; last error text when sync refused.

Dashboard tab « Tableau de bord » (last): Synchro checkbox; ranking table with formulas pulling each tab's Total km, RANK, gap to first; hour grid (rows heure 1…12 × 6 teams, `SUMIF(tab!J:J, h, tab!E:E)`) + column chart; « Tous les coureurs » stacked from each tab's table 3 with `FILTER`.

`sync()` order: return if checkbox unchecked; `UrlFetchApp.fetch(url, { headers: { 'x-backup-key': key }, muteHttpExceptions: true })`; if not `isUsable` → write error in banner, stop; per team: create the tab with `setup` layout if missing (team added later), then `setValues` only on raw columns, clearing raw rows beyond the new length; write header raw cells and `lastSync`; rename tabs if team names changed.

- [ ] **Step 1: Failing tests** (`tests/backup-sheet.test.ts`, vm context with no Google globals): `roundValues` returns 49 rows of 9 columns for a 49-round team; `addedKmFormula(7)` equals `=IF(C7="","",C7-IFERROR(LOOKUP(2,1/(C$6:C6<>""),C$6:C6),C7)+D7)`; `isUsable({teams: []}) === false`, `isUsable(null) === false`, `isUsable(validFixture) === true`; `teamTabName` ≤ 30 chars.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** Write `scripts/backup-sheet.gs` (pure functions first, Google layer after, `// @ts-nocheck` style comments in French).
- [ ] **Step 4:** tests PASS; `node --check` on a `.js` copy passes.
- [ ] **Step 5:** Commit `Backup sheet: Apps Script layout and minute sync`.

### Task 4: Ship and hand over

**Files:**
- Modify: `8to8/README.md` (section « Google Sheet de secours » : the three setup steps for Ilias, what each tab shows, manual mode)

- [ ] **Step 1:** Full `npx vitest run` and `npx tsc --noEmit` green, `npm run build` OK.
- [ ] **Step 2:** Generate a 40-char random key; set `BACKUP_KEY` on the Vercel project (production) with `mcp__Vercel__create_project_env`; never print it in chat except to hand it to Ilias for `setup()`.
- [ ] **Step 3:** Push the branch, deploy production (same path as the last deploy), check `/api/backup` with `mcp__Vercel__web_fetch_vercel_url`: 401 without key.
- [ ] **Step 4:** Create the spreadsheet « 8 to 8 · Sauvegarde course » in Ilias's Drive with `mcp__Google_Drive__create_file` (Google Sheets type).
- [ ] **Step 5:** Commit README; tell Ilias the 3 steps (open the sheet → Extensions → Apps Script, paste `backup-sheet.gs`, run `setup` and authorise), and what was verified versus not (the minute trigger and real Google rendering are only checkable once he runs `setup`).
