'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { teamOfAction } from '@/core/publish';
import { currentRound, roundAt } from '@/core/rounds';
import { requireRole } from '@/core/session';
import { simulate } from '@/core/simulate';
import { getStore, type Store } from '@/core/store';
import { buildTestRace, normalizeSetup, type TestRecord, type TestSetup } from '@/core/testrace';
import type { NewAction, RaceData } from '@/core/types';
import { freshCode } from '../../codes';

const R = fr.rehearsal;
const MIN = 60_000;

function back(flag: 'ok' | 'err', message: string): never {
  revalidatePath('/', 'layout');
  redirect(`/admin/test?${flag}=${encodeURIComponent(message)}`);
}

/** Où placer « maintenant » dans la course fictive : temps écoulé depuis le départ (négatif = avant le départ). */
const POINTS: Record<string, (duration: number) => number> = {
  before: () => -3 * MIN,
  q1: (d) => Math.round(d / 4),
  half: (d) => Math.round(d / 2),
  q3: (d) => Math.round((d * 3) / 4),
  last: (d) => d - MIN,
  done: (d) => d + MIN,
};

const num = (f: FormData, k: string) => Number(String(f.get(k) ?? '').trim());

/** Tapis prêts (premier coureur, compteur à zéro) puis départ, à l'instant `now`. */
function goNow(data: RaceData, now: number): NewAction[] {
  const out: NewAction[] = [];
  const teams = data.teams.filter((t) => !t.archived).sort((a, b) => a.sort - b.sort);
  teams.forEach((t, i) => {
    const first = data.runners.filter((r) => r.teamId === t.id && !r.archived).sort((a, b) => a.sort - b.sort)[0];
    if (first) out.push({ id: randomUUID(), at: now - 2000 + i, device: 'test', kind: 'reading', teamId: t.id, runnerId: first.id, dam: 0 });
  });
  out.push({ id: randomUUID(), at: now, device: 'test', kind: 'start' });
  return out;
}

/** Remet le journal à zéro et repart avec les horaires du test, à partir de maintenant. */
async function launch(store: Store, setup: TestSetup, real: { startAt: number; endAt: number }, test: TestRecord) {
  const now = Date.now();
  const startAt = setup.startNow ? now : now + 5 * MIN;
  const endAt = startAt + setup.minutes * MIN;
  const current = await store.load();
  await store.wipeRace();
  await store.saveSettings({ startAt, endAt, rehearsal: true, realTimes: real, test, epoch: now, call: null, screen: { ...current.settings.screen, podiumAt: null, forced: null, banner: null } });
  if (setup.startNow) await store.append(goNow(await store.load(), now), 'admin');
}

/**
 * Lance un test tout de suite : invente les équipes, les coureurs et les arbitres demandés, cache les vrais
 * (ils reviennent à l'arrêt), puis donne le départ maintenant ou laisse l'organisateur le donner.
 */
export async function startTest(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  if (data.actions.length > 0 && !data.settings.rehearsal) back('err', R.blocked);
  if (data.settings.test) back('err', R.test.already);
  const setup = normalizeSetup({ teams: num(form, 'teams'), runners: num(form, 'runners'), referees: num(form, 'referees'), minutes: num(form, 'minutes'), startNow: form.get('start') !== 'later' });
  const built = buildTestRace(setup, Date.now().toString(36));
  const test: TestRecord = {
    teams: built.teams.map((t) => t.id),
    runners: built.runners.map((r) => r.id),
    referees: built.referees.map((r) => r.id),
    hiddenTeams: data.teams.filter((t) => !t.archived).map((t) => t.id),
    hiddenReferees: data.referees.filter((r) => r.active).map((r) => r.id),
    setup,
  };
  const real = data.settings.realTimes ?? { startAt: data.settings.startAt, endAt: data.settings.endAt };
  // Le registre d'abord : si quelque chose casse au milieu, « Arrêter le test » sait quoi remettre.
  await store.saveSettings({ test, rehearsal: true, realTimes: real });
  for (const t of data.teams.filter((x) => test.hiddenTeams.includes(x.id))) await store.saveTeam({ ...t, archived: true });
  for (const r of data.referees.filter((x) => test.hiddenReferees.includes(x.id))) await store.saveReferee({ ...r, active: false });
  for (const t of built.teams) await store.saveTeam(t);
  for (const r of built.runners) await store.saveRunner(r);
  const pool: { codeHash: string }[] = [...data.referees];
  for (const a of built.referees) {
    const { codeHash, codeSeal } = freshCode(pool);
    pool.push({ codeHash });
    await store.saveReferee({ ...a, codeHash, codeSeal, active: true, gen: 1 });
  }
  await launch(store, setup, real, test);
  back('ok', setup.startNow ? R.test.started : R.test.ready);
}

/** Repart de zéro avec les mêmes équipes et les mêmes arbitres : leurs liens et leurs codes restent bons. */
export async function restartTest() {
  await requireRole('admin');
  const store = getStore();
  const { settings } = await store.load();
  if (!settings.test || !settings.realTimes) back('err', R.test.none);
  await launch(store, settings.test.setup, settings.realTimes, settings.test);
  back('ok', settings.test.setup.startNow ? R.test.started : R.test.ready);
}

/** Supprime tout ce que le test a créé, remet les vraies équipes, les vrais arbitres et les vrais horaires. */
async function endTest(store: Store, data: RaceData) {
  const test = data.settings.test;
  await store.wipeRace();
  if (test) {
    for (const id of test.runners) await store.remove('runner', id);
    for (const id of test.referees) await store.remove('referee', id);
    for (const id of test.teams) await store.remove('team', id);
    for (const t of data.teams.filter((x) => test.hiddenTeams.includes(x.id))) await store.saveTeam({ ...t, archived: false });
    for (const r of data.referees.filter((x) => test.hiddenReferees.includes(x.id))) await store.saveReferee({ ...r, active: true });
  }
  const real = data.settings.realTimes;
  await store.saveSettings({
    rehearsal: false, realTimes: null, test: null, epoch: Date.now(), call: null,
    ...(real ? { startAt: real.startAt, endAt: real.endAt } : {}),
    // Intervalle des appels changé pendant le test : on remet celui de la vraie course.
    ...(real?.roundMin !== undefined ? { roundMin: real.roundMin, autoPublishMin: real.autoPublishMin ?? data.settings.autoPublishMin } : {}),
    screen: { ...data.settings.screen, podiumAt: null, forced: null, banner: null },
  });
}

export async function stopTest() {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  if (!data.settings.rehearsal && !data.settings.test) back('err', R.test.none);
  await endTest(store, data);
  back('ok', R.test.stopped);
}

export async function startRehearsal(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  if (data.actions.length > 0 && !data.settings.rehearsal) back('err', R.blocked);
  if (!data.teams.some((t) => !t.archived && data.runners.some((r) => r.teamId === t.id && !r.archived))) back('err', R.needTeams);

  const real = data.settings.realTimes ?? { startAt: data.settings.startAt, endAt: data.settings.endAt };
  const duration = data.settings.test ? data.settings.test.setup.minutes * MIN : real.endAt - real.startAt;
  const elapsed = (POINTS[String(form.get('point'))] ?? POINTS.half)(duration);
  const now = Date.now();
  const startAt = now - elapsed;
  const settings = { ...data.settings, startAt, endAt: startAt + duration };

  await store.wipeRace();
  await store.saveSettings({ startAt, endAt: settings.endAt, rehearsal: true, realTimes: real, test: data.settings.test ?? null, epoch: now, call: null, screen: { ...data.settings.screen, podiumAt: null, forced: null, banner: null } });
  const actions = simulate({ ...data, settings, actions: [] }, now, Math.floor(now / 1000) % 100_000);
  for (let i = 0; i < actions.length; i += 400) await store.append(actions.slice(i, i + 400), 'admin');
  // Tout est publié jusqu'au dernier tour : il reste quelques relevés en attente pour essayer la publication.
  const after = await store.load();
  const k = currentRound(settings, now);
  const byId = new Map(after.actions.map((a) => [a.id, a]));
  const upTo: Record<string, number> = {};
  for (const a of after.actions) {
    const t = teamOfAction(a, byId);
    if (t && (k === null || a.at <= roundAt(settings, k))) upTo[t] = Math.max(upTo[t] ?? 0, a.seq);
  }
  if (Object.keys(upTo).length > 0) await store.append([{ id: randomUUID(), at: now, device: 'test', kind: 'publish', upTo }], 'admin');
  back('ok', R.filled(actions.length));
}

/** Seule façon d'effacer le journal. Demande de taper le nom de la course. */
export async function wipeRace(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const { settings } = await store.load();
  if (String(form.get('confirm') ?? '').trim().toLowerCase() !== settings.name.trim().toLowerCase()) back('err', R.wipeBad);
  await endTest(store, await store.load());
  back('ok', R.wiped);
}
