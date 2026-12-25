# 8 to 8 — Referees per treadmill, controlled publication, proofs: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each treadmill gets its own referee accounts limited to that treadmill; distances reach the public only after the organiser (or a safety-net timer) publishes them every 15 minutes; each reading can carry a photo proof.

**Architecture:** Still event-sourced. A new `publish` action carries, per team, the highest `seq` the organiser saw; the public snapshot is `computeRace` over the actions at or below each team's cut, while current runner and pauses stay live. Referees, nudges and proofs are new store entities; scope is enforced per action in `postActions`.

**Tech Stack:** Next.js 16.3.8 (read `8to8/AGENTS.md`), React 19, TypeScript strict, vitest, Supabase Postgres via `public.e8to8_api`, plain CSS. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-03-8to8-arbitres-publication-design.md` (extends `2026-12-02-8to8-design.md`).

## Global Constraints

- All paths below are relative to `8to8/`. All UI strings live in `src/core/fr.ts`, in French.
- Distances stay integer decametres. Journal stays append-only.
- Migration `supabase/migrations/0002_e8to8_referees.sql` is additive: code deployed from commit `d1663a9` must keep working against it.
- Nothing unpublished may appear in `PublicSnapshot`, `/api/state`, `/ecran`, `/suivi`.
- A failed photo or network never blocks or loses a reading.
- Defaults: `roundMin` 15, `autoPublishMin` 5 (0 = never), `proof` `'asked'`, `balance.minSharePct` 75, round "filled" window starts 2 min before the round time, referee login limit 40 failures / 15 min / IP on its own key, proof image 1024 px wide, max 400 KB stored.
- No server cron: auto-publication runs inside requests.
- Commit after each task; push to `claude/brave-johnson-49qlh3` only.

## Rulings (designer's calls beyond the spec)

- Team `pause`/`resume` are always part of the published view (they show live and reveal no distance).
- Auto-publication emits one action per evaluation, id `auto-<epoch>-<k>-<maxSeq>`, for every eligible team; a held team is published automatically as soon as its anomaly is corrected within the round (simpler than "wait for next round", and never publishes a still-anomalous figure).
- Reassigned referee: `Referee` keeps `prevTeamId` and `movedAt`; an action for `prevTeamId` with `at <= movedAt` is accepted with `flag: 'reassigned'` and is held from auto-publication. Deactivated referee: GET refused, POST accepted for actions with `at <= deactivatedAt`.
- Referee codes are stored as SHA-256 of `code` + app pepper (`SESSION_SECRET` is not available in SQL, so the hash is computed in the app and SQL only compares).

## Review Focus

1. A reading queued offline before a publication and delivered after it must stay pending (cut is on `seq`, not `at`) — test in Task 1.
2. A referee posting a batch where one action targets another treadmill: that action is refused, the others are stored, the phone's queue is not poisoned — test in Task 4.
3. Organiser away for an hour: every round auto-publishes clean teams; a team with a `lower` reading stays held — test in Task 2.
4. Editing an already-published reading must not change the public total until the next publication — test in Task 1.
5. Nothing published yet at 08:20: public totals are 0 but the current runner shows — test in Task 4.

---

### Task 1: Published view

**Files:** Modify `src/core/types.ts`, `src/core/defaults.ts`, `src/core/race.ts`, `tests/helpers.ts`. Create `src/core/publish.ts`, `tests/publish.test.ts`.

**Interfaces — produces:**
```ts
// types.ts
type Referee = { id: Id; name: string; teamId: Id; codeHash: string; active: boolean; sort: number; gen: number;
                 prevTeamId?: Id | null; movedAt?: number | null; deactivatedAt?: number | null };
type Nudge = { id: Id; teamId: Id; at: number; text: string };
type ProofMeta = { actionId: Id; refereeId: Id | null; takenAt: number; receivedAt: number };
ActionKind += 'publish';  ActionPayload += { kind: 'publish'; upTo: Record<Id, number> };
NewAction += { refereeId?: Id | null; flag?: 'reassigned' };
Settings += { roundMin: number; autoPublishMin: number; proof: 'off' | 'asked' | 'required' };
Settings.balance = { minSharePct: number; notRunAfterMin: number };
RaceData += { referees: Referee[]; nudges: Nudge[]; proofs: ProofMeta[] };
// publish.ts
teamOfAction(a: Action, byId: Map<Id, Action>): Id | null   // edit/void → team of target; global → null
publishCuts(actions: Action[], before?: number): Record<Id, number>   // max upTo per team; `before` = only publish actions with seq < before
publishedActions(actions: Action[], cuts: Record<Id, number>): Action[]  // global + pause/resume + team actions with seq <= cut
pendingActions(actions: Action[]): Record<Id, Action[]>
lastPublish(actions: Action[]): (Action & { kind: 'publish' }) | null   // highest seq
publishTimes(actions: Action[]): Record<Id, number>   // per team, `at` of its latest publish
// race.ts
computeRace(settings, teams, actions, now, freeze?: Record<Id, number>)  // open stint runMs counted up to min(now, freeze[team])
```
`twoDevices` is not raised when both readings have different non-null `refereeId`.

- [ ] Tests (`tests/publish.test.ts`): (a) readings seq 1–3 for team A, publish `upTo {A: 2}` → published total uses readings 1–2 only; (b) reading with `at` earlier than the publish but higher `seq` stays pending; (c) `edit` of a published reading with seq above the cut does not change the published total, does after a later publish; (d) no publish → published totals 0, `pendingActions` lists everything; (e) team pause is in the published set regardless of cut; (f) `freeze` stops the open stint's `runMs` at the freeze time; (g) two referees, same team, 5 s apart → no `twoDevices`.
- [ ] Run `npx vitest run tests/publish.test.ts` → fails. Implement. Run full `npx vitest run` → green (update `tests/helpers.ts` settings to the new shape). Commit.

### Task 2: Rounds, auto-publication, publication moments, balance

**Files:** Create `src/core/rounds.ts`, `tests/rounds.test.ts`. Modify `src/core/stats.ts`, `tests/stats.test.ts`.

**Interfaces — produces:**
```ts
// rounds.ts
roundAt(s: Settings, k: number): number                         // startAt + k*roundMin
currentRound(s: Settings, now: number): number | null           // null before startAt; last round is the one at endAt
type RoundRow = { teamId: Id; filled: boolean; lastPending: Action | null; pendingCount: number; deltaDam: number;
                  anomalies: AnomalyKind[]; reassigned: boolean; maxSeq: number; publishedThisRound: boolean; idleMs: number | null };
roundRows(data: RaceData, full: Race, published: Race, k: number, now: number): RoundRow[]
HELD: AnomalyKind[] = ['lower', 'speed', 'jump', 'resetHigh']
autoPublish(data: RaceData, now: number): NewAction | null      // device 'auto', id `auto-${epoch}-${k}-${maxSeq}`
// stats.ts
publishMoments(s: Settings, teams: Team[], before: Race, after: Race, at: number): Moment[]   // net overtakes, highest milestone crossed per team, event milestone; max 3, lead change first
minRunMs(s: Settings, runnerCount: number): number
type BalanceRow = { teamId: Id; minMs: number; needMs: number; remainingMs: number; feasible: boolean;
                    runners: { runnerId: Id; runMs: number; missingMs: number }[] };
balanceRows(s: Settings, race: Race, runners: Runner[], now: number): BalanceRow[]
BalanceFlag.kind = 'notRun' | 'underMin' | 'unreachable'      // 'overShare' and distance-based underMin removed
```
`autoPublish` returns null when: race not started, `now >= endAt`, `autoPublishMin === 0`, `now < roundAt(k) + autoPublishMin`, or no eligible team. Eligible = has pending actions, no `publish` including it with `at >= roundAt(k)`, no `HELD` anomaly on a pending action, no pending `flag: 'reassigned'`.

- [ ] Tests: filled window (reading at round−2 min counts, round−3 min does not); auto-publish at +5 min publishes clean teams and omits the team with a `lower` pending reading; a team already published manually this round is omitted; `autoPublishMin 0` → null; two calls on the same state give the same id; `publishMoments` A passes B and C in one batch → one overtake for the lead, cap 3; `minRunMs` 6 runners 75 % → 5 400 000, 8 → 4 050 000; `feasible` false when summed `missingMs` > time left.
- [ ] Fail → implement → full suite green → commit.

### Task 3: Store and SQL

**Files:** Create `supabase/migrations/0002_e8to8_referees.sql`. Modify `src/core/store.ts`, `store-rpc.ts`, `store-memory.ts`, `tests/store.test.ts`, `tests/db-check.sh`.

**Interfaces — produces (Store):**
```ts
append(actions: NewAction[], actor: 'admin' | 'referee'): …            // unchanged; refereeId/flag travel inside each action
saveReferee(r: Referee): Promise<void>;  remove(kind: … | 'referee', id)
checkRefereeCode(codeHash: string, ipHash: string): Promise<{ result: 'ok'; refereeId: Id } | { result: 'bad' | 'rate' }>
addNudge(n: Nudge): Promise<void>
putProof(p: { actionId: Id; refereeId: Id | null; takenAt: number; dataUrl: string }): Promise<void>
getProof(actionId: Id): Promise<{ type: string; bytes: Uint8Array } | null>
```
`load()` returns `referees`, `nudges`, `proofs` (metadata only). `wipeRace` also clears nudges and proofs. SQL: referees and nudges as `docs` kinds; table `e8to8.proofs(action_id text primary key, referee_id text, taken_at bigint, received_at bigint, type text, data bytea)`; `check_referee` uses rate key `'ref:' || ip_hash`, 40 / 15 min; `actions` keeps `referee_id` and `flag` (inside the stored payload or as columns, whichever the existing `append` makes simplest); actor check unchanged.

- [ ] Store tests for each new method on `MemoryStore` (referee round-trip, code check ok/bad/rate at 40, proof round-trip, wipe clears proofs). `db-check.sh` gains checks for the same against local Postgres, plus "0001 functions still answer".
- [ ] Fail → implement → `npx vitest run` and `bash tests/db-check.sh` green → commit.

### Task 4: Actor, scope, public snapshot

**Files:** Modify `src/core/token.ts`, `session.ts`, `api.ts`, `snapshot.ts`, `src/app/auth.ts`, `src/app/api/referee/route.ts`, `src/app/api/state/route.ts`, `tests/api.test.ts`, `tests/session.test.ts`. Create `tests/snapshot.test.ts`.

**Interfaces — produces:**
```ts
// token.ts
signToken(role, expSec, secret, sub?: string): string      // `${exp}.${sub ?? ''}.${mac}`; old two-part tokens are rejected
readToken(raw, role, secret, nowSec): { sub: string } | null
// session.ts
type Actor = { role: 'admin' } | { role: 'referee'; referee: Referee };
currentActor(opts?: { allowInactive?: boolean }): Promise<Actor | null>   // sub = `${id}:${gen}`, checked against the store
hashCode(code: string): string
// api.ts
postActions(store, actor: Actor | null, body, now): Promise<ApiResult>
  // 200 { version, stored: Id[], refused: { id: Id; reason: 'bad' | 'scope' | 'locked' }[] }
refereeView(data: RaceData, actor: Actor): RaceData & { me: { id, name, teamId } | null }
publicState(store, clientV, now)   // runs autoPublish at most every 10 s per instance
// snapshot.ts
PublicSnapshot += { publishedAt: number | null }
```
Scope table as in the spec §1 plus rulings. `publish`: admin only, `upTo` keys must be known teams, values non-negative integers; allowed while locked. `refereeView` strips `codeHash` for everyone, and for a referee keeps only own team, its runners, own-team and global actions, own nudges, no proofs, no other referees. `buildSnapshot`: totals/ranking/runner stats/records/hours from the published race frozen per team at `publishTimes`; `currentRunnerId`, `currentSince`, `paused`, `status`, `globalPaused` from the full race; `moments` = clock moments (`hour`, `finalHour`) + `publishMoments(before, after, lastPublish.at)`.

- [ ] Tests: batch with one foreign-team reading → refused `scope`, others stored; referee `publish`/`adjust`/`start` refused; referee voiding an admin `adjust` refused, voiding binôme's reading stored; reassigned action accepted with flag; inactive referee GET 401; snapshot before any publish → totals 0 and `currentRunnerId` set (Review Focus 5); snapshot after publish shows cut totals and `publishedAt`; `publicState` appends the auto action once.
- [ ] Fail → implement → suite green → commit.

### Task 5: Referee accounts and the referee page

**Files:** Create `src/app/admin/(panel)/arbitres/page.tsx`, `actions.ts`. Modify `src/app/admin/Shell.tsx` (menu order from spec §8), `src/app/arbitre/login/page.tsx`, `LoginCard.tsx`, `src/app/arbitre/Referee.tsx`, `referee.css`, `src/client/queue.ts`, `tests/queue.test.ts`, `src/core/fr.ts`, `scripts/seed-dev.mjs`, `public/sw.js` (bump cache name).

- Admin page: list by treadmill; create (name + treadmill) → shows the 6-digit code once with a QR to `/arbitre/login?code=…`; rename, move (sets `prevTeamId`, `movedAt`), deactivate (`deactivatedAt`), regenerate (`gen + 1`). Codes are generated server-side and unique.
- Queue: `flush` settles ids in `stored` and in `refused`; returns refused list so the page can show « saisie refusée ».
- Referee page for a referee: no team list, header = name · Tapis n · team colour; « saisi par X à hh:mm » under the last reading; round banner at each `roundAt(k)` (sound, vibration, stays until a reading falls in the round window) with « Relevé du tour » opening the keypad on the current runner; nudges shown the same way while `nudge.at > lastReadingAt`; Wake Lock while visible. Admin keeps the six-team view.
- [ ] Queue tests for refused settling; fail → implement → green. Build (`npx next build`), run locally with the memory store, drive with Playwright: log in as a referee, enter a reading, see only one treadmill, banner appears when the clock crosses a round. Commit.

### Task 6: Round control, publication on screen

**Files:** Create `src/app/dashboard/Round.tsx`, `RoundAlert.tsx`. Modify `src/app/dashboard/page.tsx`, `data.ts`, `actions.ts`, `src/app/ecran/Classement.tsx`, `Overlays.tsx`, `ecran.css`, `src/app/admin/(panel)/regie/*`, `telecommande/page.tsx`, `src/core/simulate.ts`, `tests/simulate.test.ts`, `src/app/suivi/*` as needed.

- Dashboard block as sketched in spec §3; server actions `publishTeams(form)` (hidden `upTo` JSON rendered with the page), `nudgeTeam(form)`, `lockRace()`. Team with held anomaly or `reassigned` → confirm step. Dashboard tables show full data with « en attente » where full ≠ published.
- `RoundAlert` (client): beep + badge when all teams filled, or at round + 3 min with late teams; red row when `idleMs > 20 min`.
- Screen: when `publishedAt` changes → « Classement mis à jour » overlay, rows animate; header shows « Mis à jour à hh:mm ». Podium buttons disabled with a reason while anything is pending.
- Simulation produces referees and a publish per round.
- [ ] Simulate test updated; drive with Playwright: two referee entries stay off `/ecran` totals, runner name changes live, publish → totals move. Commit.

### Task 7: Settings, test section, balance

**Files:** Modify `src/app/admin/(panel)/reglages/page.tsx`, `src/app/admin/actions.ts`, `src/core/validate.ts`, `tests/admin-validate.test.ts`, `src/app/dashboard/Balance.tsx`, `resultats/*`. Move `repetition/page.tsx` + `actions.ts` into Réglages as section « Test (répétition) »; `/admin/repetition` redirects to `/admin/reglages#test`. Remove the shared referee code field.

- Validation: `roundMin` 5–60, `autoPublishMin` 0–30, `proof` enum, `minSharePct` 0–100.
- Balance: bar « couru / minimum » per runner, team flagged `unreachable`; results list runners under the minimum.
- [ ] Validation tests → implement → green → commit.

### Task 8: Photo proof

**Files:** Create `src/client/proofs.ts` (IndexedDB queue: `add`, `pending`, `flush`), `src/app/api/referee/proof/route.ts`, `src/app/preuve/[id]/route.ts` (admin only). Modify `Referee.tsx`, `Round.tsx`, `src/app/dashboard/journal/*`, `src/core/api.ts` (`postProof(store, actor, body, now)`), `tests/api.test.ts`.

- `postProof`: 401 without actor; 409 `unknown_action` when the action is not in the journal yet (client retries); 403 when the action's team is not the referee's; 413 above 400 KB; idempotent on `actionId`.
- Page: after a stored reading, « Photo du tapis » (`<input type="file" accept="image/*" capture="environment">`), `shrinkImage` to 1024 px; `proof: 'required'` keeps a reminder chip until done; `'off'` hides it.
- [ ] `postProof` tests → implement → green; Playwright upload with a fixture image; commit.

### Task 9: Per-referee view, media categories, docs, release

**Files:** Create `src/app/dashboard/arbitres/page.tsx`. Modify `src/app/dashboard/journal/*` (column + `?arbitre=` filter), `layout.tsx`, `src/app/admin/(panel)/medias/page.tsx` (+ actions to replace a team logo / runner photo), `README.md`, deck slides only if the user asks.

- Per referee: readings, last reading, rounds filled/missed, edits and voids, anomalies, missing photos.
- Médias sections: Partenaires, Équipes, Participants (grouped by team, count of missing photos), Écran.
- [ ] Full `npx vitest run`, `npx tsc --noEmit`, `npx next build`, `bash tests/db-check.sh`; Playwright pass over every changed page at phone and desktop width; independent whole-branch review; fix findings; apply migration 0002 to Supabase; deploy; verify `/api/state` live. Commit and push.
