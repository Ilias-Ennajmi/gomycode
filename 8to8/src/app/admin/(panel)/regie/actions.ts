'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { podiumAtFor, type PodiumPhase } from '@/core/podium';
import { pendingActions } from '@/core/publish';
import { computeRace } from '@/core/race';
import { requireRole } from '@/core/session';
import { getStore } from '@/core/store';
import type { ScreenState, WidgetKey } from '@/core/types';

function backOf(form?: FormData): string {
  const b = form?.get('back');
  return b === 'remote' ? '/admin/telecommande' : b === 'dash' ? '/dashboard' : '/admin/regie';
}

/** La télécommande et la régie partagent les mêmes actions : chacune revient sur sa page. */
async function update(change: (s: ScreenState) => ScreenState, form?: FormData): Promise<never> {
  const back = backOf(form);
  await requireRole('admin');
  const store = getStore();
  const { settings } = await store.load();
  await store.saveSettings({ screen: change(settings.screen) });
  revalidatePath(back);
  redirect(back);
}

export async function saveRotation(form: FormData) {
  await update((s) => ({
    ...s,
    widgets: s.widgets.map((w) => {
      const sec = Number(form.get(`sec-${w.key}`));
      return { key: w.key, on: form.get(`on-${w.key}`) === 'on', seconds: Number.isFinite(sec) ? Math.min(120, Math.max(4, Math.round(sec))) : w.seconds };
    }),
  }), form);
}

export async function forceWidget(form: FormData) {
  const key = String(form.get('key')) as WidgetKey;
  await update((s) => (s.widgets.some((w) => w.key === key) ? { ...s, forced: { kind: 'widget', key } } : s), form);
}

export async function forceMedia(form: FormData) {
  const id = String(form.get('id'));
  await update((s) => ({ ...s, forced: { kind: 'media', id } }), form);
}

export async function backToLive(form: FormData) {
  await update((s) => ({ ...s, forced: null }), form);
}

export async function sendBanner(form: FormData) {
  const text = String(form.get('text') ?? '').trim().slice(0, 80);
  const minutes = Math.min(120, Math.max(1, Math.round(Number(form.get('minutes')) || 2)));
  await update((s) => ({ ...s, banner: text ? { text, until: Date.now() + minutes * 60_000 } : null }), form);
}

export async function clearBanner(form: FormData) {
  await update((s) => ({ ...s, banner: null }), form);
}

/** Le podium ne se lance qu'une fois la course terminée. */
export async function startPodium(form: FormData) {
  await requireRole('admin');
  const data = await getStore().load();
  const finished = computeRace(data.settings, data.teams, data.actions, Date.now()).status === 'finished';
  // Le podium montre le classement publié : il ne part pas tant qu'un relevé attend.
  if (finished && Object.values(pendingActions(data.actions)).some((l) => l.length > 0)) {
    redirect(`${backOf(form)}?err=${encodeURIComponent(fr.rehearsal.podiumPending)}`);
  }
  await update((s) => (finished ? { ...s, podiumAt: podiumAtFor('podium', Date.now()), forced: null } : s), form);
}

export async function stopPodium(form: FormData) {
  await update((s) => ({ ...s, podiumAt: null }), form);
}

/** Saute à un visuel de la cérémonie déjà lancée : podium, équipe gagnante ou classement général. */
export async function jumpPodium(form: FormData) {
  const phase = String(form.get('phase')) as PodiumPhase;
  if (phase !== 'podium' && phase !== 'winner' && phase !== 'ranking') return update((s) => s, form);
  await update((s) => (s.podiumAt === null ? s : { ...s, podiumAt: podiumAtFor(phase, Date.now()) }), form);
}
