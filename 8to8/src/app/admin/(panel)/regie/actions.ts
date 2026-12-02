'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { computeRace } from '@/core/race';
import { requireRole } from '@/core/session';
import { getStore } from '@/core/store';
import type { ScreenState, WidgetKey } from '@/core/types';

async function update(change: (s: ScreenState) => ScreenState): Promise<never> {
  await requireRole('admin');
  const store = getStore();
  const { settings } = await store.load();
  await store.saveSettings({ screen: change(settings.screen) });
  revalidatePath('/admin/regie');
  redirect('/admin/regie');
}

export async function saveRotation(form: FormData) {
  await update((s) => ({
    ...s,
    widgets: s.widgets.map((w) => {
      const sec = Number(form.get(`sec-${w.key}`));
      return { key: w.key, on: form.get(`on-${w.key}`) === 'on', seconds: Number.isFinite(sec) ? Math.min(120, Math.max(4, Math.round(sec))) : w.seconds };
    }),
  }));
}

export async function forceWidget(form: FormData) {
  const key = String(form.get('key')) as WidgetKey;
  await update((s) => (s.widgets.some((w) => w.key === key) ? { ...s, forced: { kind: 'widget', key } } : s));
}

export async function forceMedia(form: FormData) {
  const id = String(form.get('id'));
  await update((s) => ({ ...s, forced: { kind: 'media', id } }));
}

export async function backToLive() {
  await update((s) => ({ ...s, forced: null }));
}

export async function sendBanner(form: FormData) {
  const text = String(form.get('text') ?? '').trim().slice(0, 80);
  const minutes = Math.min(120, Math.max(1, Math.round(Number(form.get('minutes')) || 2)));
  await update((s) => ({ ...s, banner: text ? { text, until: Date.now() + minutes * 60_000 } : null }));
}

export async function clearBanner() {
  await update((s) => ({ ...s, banner: null }));
}

/** Le podium ne se lance qu'une fois la course terminée. */
export async function startPodium() {
  await requireRole('admin');
  const data = await getStore().load();
  const finished = computeRace(data.settings, data.teams, data.actions, Date.now()).status === 'finished';
  await update((s) => (finished ? { ...s, podiumAt: Date.now() + 1500, forced: null } : s));
}

export async function stopPodium() {
  await update((s) => ({ ...s, podiumAt: null }));
}
