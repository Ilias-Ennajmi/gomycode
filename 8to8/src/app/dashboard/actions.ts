'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { postActions } from '@/core/api';
import { fr } from '@/core/fr';
import { parseKm } from '@/core/km';
import { MANUAL_CALL_DELAY_MS } from '@/core/rounds';
import { formatClock } from '@/core/time';
import { requireRole } from '@/core/session';
import { getStore } from '@/core/store';

/** Pénalité, bonus ou compensation : une distance signée sur une équipe, avec un motif obligatoire. */
export async function addAdjustment(form: FormData) {
  await requireRole('admin');
  const raw = String(form.get('km') ?? '').trim();
  const abs = parseKm(raw.replace(/^[+-]/, ''));
  const dam = abs === null ? 0 : raw.startsWith('-') ? -abs : abs;
  const store = getStore();
  const res = await postActions(
    store, { role: 'admin' },
    { epoch: (await store.load()).settings.epoch ?? 0, actions: [{ id: randomUUID(), at: Date.now(), device: 'back-office', kind: 'adjust', teamId: String(form.get('teamId') ?? ''), dam, reason: String(form.get('reason') ?? '') }] },
    Date.now(),
  );
  const q = res.status === 200 ? `ok=${encodeURIComponent(fr.admin.saved)}` : `err=${encodeURIComponent(res.status === 403 ? fr.referee.locked : fr.dash.adjustBad)}`;
  redirect(`/dashboard?${q}#ajustement`);
}

/** Publie les tapis choisis, chacun jusqu'au numéro d'ordre que l'organisateur avait sous les yeux. */
export async function publishTeams(form: FormData) {
  await requireRole('admin');
  const upTo: Record<string, number> = {};
  for (const part of String(form.get('cut') ?? '').split(',')) {
    const [teamId, seq] = part.split(':');
    if (teamId && Number.isInteger(Number(seq)) && Number(seq) > 0) upTo[teamId] = Number(seq);
  }
  if (Object.keys(upTo).length === 0) redirect('/dashboard');
  const store = getStore();
  const res = await postActions(
    store, { role: 'admin' },
    { epoch: (await store.load()).settings.epoch ?? 0, actions: [{ id: randomUUID(), at: Date.now(), device: 'back-office', kind: 'publish', upTo }] },
    Date.now(),
  );
  revalidatePath('/dashboard');
  redirect(`/dashboard?${res.status === 200 ? `ok=${encodeURIComponent(fr.dash.round.published)}` : `err=${encodeURIComponent(fr.dash.round.publishBad)}`}`);
}

/** Relance l'arbitre d'un tapis : son téléphone sonne et affiche le message. */
export async function nudgeTeam(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const teamId = String(form.get('teamId') ?? '');
  if (!(await store.load()).teams.some((t) => t.id === teamId)) redirect('/dashboard');
  await store.addNudge({ id: randomUUID(), teamId, at: Date.now(), text: String(form.get('text') ?? '').trim().slice(0, 140) });
  revalidatePath('/dashboard');
  redirect(`/dashboard?ok=${encodeURIComponent(fr.dash.round.nudged)}`);
}

/** Où revenir après un appel : le tableau de bord ou la page Test, jamais ailleurs. */
const backTo = (form: FormData) => {
  const b = String(form.get('back') ?? '');
  return b === '/admin/test' ? b : '/dashboard';
};
const go = (form: FormData, kind: 'ok' | 'err', msg: string): never => redirect(`${backTo(form)}?${kind}=${encodeURIComponent(msg)}#appel`);

/** Tous les tapis saisissent leur chiffre dans vingt secondes, au même instant. Un message facultatif s'affiche avec l'appel. */
export async function callNow(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const { settings, actions } = await store.load();
  if (!actions.some((a) => a.kind === 'start')) go(form, 'err', fr.dash.call.notStarted);
  const at = Date.now() + MANUAL_CALL_DELAY_MS;
  if (at >= settings.endAt) go(form, 'err', fr.dash.call.tooLate);
  await store.saveSettings({ call: { at, text: String(form.get('text') ?? '').trim().slice(0, 140) } });
  revalidatePath('/dashboard');
  go(form, 'ok', fr.dash.call.sent(formatClock(at)));
}

/** Change l'intervalle des appels. Pendant un test, l'intervalle de la vraie course est gardé pour être remis à l'arrêt. */
export async function setCallEvery(form: FormData) {
  await requireRole('admin');
  const min = Number(form.get('roundMin'));
  if (!Number.isInteger(min) || min < 1 || min > 60) go(form, 'err', fr.admin.errNumber);
  const store = getStore();
  const { settings } = await store.load();
  const keep = settings.rehearsal && settings.realTimes && settings.realTimes.roundMin === undefined
    ? { realTimes: { ...settings.realTimes, roundMin: settings.roundMin, autoPublishMin: settings.autoPublishMin } }
    : {};
  // La publication automatique doit tomber avant l'appel suivant.
  await store.saveSettings({ ...keep, roundMin: min, autoPublishMin: Math.min(settings.autoPublishMin, Math.max(0, min - 1)) });
  revalidatePath('/dashboard');
  go(form, 'ok', fr.dash.call.everySaved(min));
}

/** Change l'arbitre au tapis depuis le tableau de bord : le téléphone du nouvel arbitre sonne, l'autre passe en veille. */
export async function setDutyFromDashboard(form: FormData) {
  await requireRole('admin');
  const teamId = String(form.get('teamId') ?? '');
  const holderId = String(form.get('holderId') ?? '');
  const store = getStore();
  const data = await store.load();
  const ref = data.referees.find((r) => r.id === holderId);
  const team = data.teams.find((t) => t.id === teamId);
  const res = await postActions(
    store, { role: 'admin' },
    { epoch: data.settings.epoch ?? 0, actions: [{ id: randomUUID(), at: Date.now(), device: 'back-office', kind: 'duty', teamId, holderId }] },
    Date.now(),
  );
  revalidatePath('/dashboard');
  const q = res.status === 200 && ref && team ? `ok=${encodeURIComponent(fr.dash.dutySet(ref.name, team.treadmill))}` : `err=${encodeURIComponent(fr.dash.dutyBad)}`;
  redirect(`/dashboard?${q}#t-${teamId}`);
}
