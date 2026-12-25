# Referee swap & referee page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make changing the referee on a treadmill one tap (from the referee's phone and from the dashboard), and redesign the Arbitres admin page as cards like the Équipes page, in separate blocks for main referees and substitutes.

**Architecture:** The `duty` action already decides who holds a treadmill (`onDuty` in `src/core/referees.ts`). We widen who may send it (the current holder may hand over to another active referee of the same treadmill), drop the QR step on the phone, add a "who holds the treadmill" control to the dashboard team table reusing the existing `setDuty` server action, and rebuild `/admin/arbitres` with card grids.

**Tech Stack:** Next.js 16 app router (server actions), React client component `Referee.tsx`, Vitest.

**Spec:** user request of 18 Dec 2026 (this conversation): "le process de changement et de choix d'arbitre de substitution n'est pas pratique", "even on the dashboard", "for the referees a similar interface to teams, icons, one block for main ones and another for substitutes".

## Global Constraints
- Race is Sat 19 Dec 08:00. Deploy freeze since 17 Dec: deploy only with the user's explicit go.
- All UI text in French, in `src/core/fr.ts`; no model identifiers in code or commits.
- No data migration: existing referees, codes, `reserve` flag and `duty` actions keep working.
- Runner phones and referee codes never appear in new public places.

## Review Focus
1. Hand over while a call is ringing/keypad open on the old holder's phone → the keypad closes, the new holder gets the call (no lost reading).
2. Handing over to a referee who is deactivated or does not cover the treadmill → refused by the server.
3. Backup referee covering 2 treadmills → the swap list on each treadmill shows only that treadmill's referees; the holder of tapis A cannot hand tapis B.
4. Organiser changes the holder from the dashboard while the old holder is offline → his queued readings still arrive (existing late/reassigned flagging unchanged).
5. Referee page with 0 substitutes / a referee with no code / inactive referees → blocks render empty-state text, nothing crashes.

---

### Task 1: Server — the holder can hand the treadmill to another referee

**Files:** Modify `src/core/api.ts:118-121`; Test `tests/duty.test.ts`

- [ ] Write failing tests in `tests/duty.test.ts`:
  - `holder hands over to a substitute of the same treadmill` → action accepted, `onDuty` returns the substitute.
  - `cannot hand over to a referee of another treadmill` → rejected.
  - `cannot hand over to an inactive referee` → rejected.
  - `a referee who does not hold the treadmill cannot give it to someone else` → rejected (taking it for oneself stays allowed).
- [ ] Run `npx vitest run tests/duty.test.ts` → the new tests FAIL.
- [ ] In the `a.kind === 'duty'` branch: accept `holderId === ref.id` (unchanged) OR (`ref` is the current holder per `onDuty(referees, effectiveActions, a.teamId)` AND the target referee is active AND `covers(target, a.teamId)`). The function needs the referee list and current actions; pass them in from the caller that already has the store.
- [ ] Run `npx vitest run` → all green. Commit `Referees: the referee on a treadmill can hand it to a named substitute`.

### Task 2: Phone — "Passer le relais" = tap a name, no QR

**Files:** Modify `src/app/arbitre/Referee.tsx` (handover sheet ~L910-930, effect ~L462), `src/core/fr.ts` (`referee.duty`)

- [ ] Handover sheet: title « Qui prend le tapis N ? », one big button per active referee of that treadmill (name + « remplaçant » / « titulaire » tag, the one marked reserve first), Cancel. Tap → `act({ kind: 'duty', teamId, holderId: chosen })`, close sheet, toast « {name} tient le tapis N ».
- [ ] Remove the QR step (`confirmed` state, `/qr?relais=` image, `qrTitle/qrText/qrWait`). Keep `/arbitre?prendre=` handling so cards already printed or QR already scanned still work.
- [ ] New holder's phone: when `holderOf(team)` becomes me (and was someone else at the previous poll), ring once and show a banner « Vous tenez le tapis N — votre téléphone sonnera aux appels ». Old holder's phone: banner « Relais passé à {name} » (Standby panel already shows it).
- [ ] If the old holder had the call keypad open for that treadmill, close it (existing guard at L463 extended to `keypad` with `purpose: 'call'`).
- [ ] Standby panel keeps « Je prends le tapis » (one tap + confirm).
- [ ] Update `tests/referee-guards.test.ts` / add a unit test for the "became holder" detector if extracted to a pure helper (`becameHolder(prev, next, meId)` in `src/core/referees.ts`).
- [ ] Commit `Referee phone: hand over by tapping the substitute's name; the new holder's phone rings`.

### Task 3: Dashboard — who holds each treadmill, changeable in one click

**Files:** Modify `src/app/dashboard/page.tsx` (team table), `src/app/dashboard/actions.ts` (re-export or wrap `setDuty` with `back` to `/dashboard`), `src/app/dashboard/dashboard.css`, `src/core/fr.ts` (`dash`)

- [ ] New column « Arbitre » in the team table: the holder's name with a status dot (green = phone seen < 60 s, grey otherwise, from the referee's last action/poll time already in `data`), and a small « ⇄ » button opening a `<details>` with one button per other active referee of that treadmill (« Mettre X au tapis »), using `ConfirmSubmit` with the question « Mettre X au tapis N à la place de Y ? ».
- [ ] Server action posts the same `duty` action as `/admin/course` (`setDuty`) and returns to `/dashboard#t-<teamId>` with the flash « X tient le tapis N ».
- [ ] Phone layout (≤720 px): the column is shown in the card layout, button first.
- [ ] Commit `Dashboard: see and change the referee on each treadmill`.

### Task 4: Arbitres page — cards like Équipes, one block for main referees, one for substitutes

**Files:** Modify `src/app/admin/(panel)/arbitres/page.tsx`, add styles to `src/app/admin/admin.css`, `src/core/fr.ts` (`admin.referees`)

- [ ] Top: three counters (Titulaires n/6 · Remplaçants n · Au tapis maintenant n/6) and the « Imprimer les cartes » button.
- [ ] Block **Arbitres principaux**: card grid (`.ref-cards`, same grid and left colour border as `.team-list`), one card per titular, ordered by treadmill: team logo (or colour initial, as on Médias), « Tapis N · Équipe », name in the big display font, icons: 🟢 au tapis / ⏸ en veille, 📱 code (●●● ●●● with show-on-click), and actions WhatsApp · Copier · QR (opens a modal/`<details>` with the QR) · Modifier (the existing edit form in a `<details>`).
- [ ] Block **Remplaçants**: same cards; the tapis line lists every treadmill covered (chips with team colours: « Tapis 1 · Tapis 2 »), plus « Mettre au tapis » per covered treadmill (same `setDuty`).
- [ ] Block **Désactivés**: compact rows as today.
- [ ] « Ajouter un arbitre » at the bottom: name, tapis, « remplaçant » checkbox, tapis couverts — one form instead of one per team.
- [ ] Nothing removed: code regeneration, delete (only if never used), activate/deactivate, extra treadmills, cards print link.
- [ ] Commit `Arbitres page: card layout with main referees and substitutes in separate blocks`.

### Task 5: Documents, gate, deploy (deploy only on the user's go)

- [ ] Update section « Passer le relais à son remplaçant » in `scratchpad/guide/guide.html` and the Word file (3 steps: Passer le relais → toucher le nom du remplaçant → son téléphone sonne, il tient le tapis). Re-export PDF, Word, Word-PDF; replace in Drive.
- [ ] Gate: `npx tsc --noEmit`, `npx vitest run`, `npx next build`.
- [ ] Local e2e (dev server, memory store): titular + substitute on two browser contexts; hand over by name → substitute rings and gets the next call; organiser hands back from the dashboard; backup referee covering 2 treadmills sees only the right names; Arbitres page at 390 px and 1440 px screenshots.
- [ ] With go: push `claude/brave-johnson-49qlh3`, deploy, check `data-dpl-id`, `get_runtime_errors` 15 min, then one handover on the real Test page with two phones.
- [ ] Note: commit 0ebfa41 (podium with logos, final ranking) is already on this branch and not yet live — this deploy would ship it too.
