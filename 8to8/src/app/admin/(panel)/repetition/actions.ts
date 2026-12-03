'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { teamOfAction } from '@/core/publish';
import { currentRound, roundAt } from '@/core/rounds';
import { requireRole } from '@/core/session';
import { simulate } from '@/core/simulate';
import { getStore } from '@/core/store';

const R = fr.rehearsal;
const MIN = 60_000;
const HOUR = 3_600_000;

function back(flag: 'ok' | 'err', message: string): never {
  revalidatePath('/', 'layout');
  redirect(`/admin/reglages?${flag}=${encodeURIComponent(message)}#test`);
}

/** Où placer « maintenant » dans la course fictive : temps écoulé depuis le départ (négatif = avant le départ). */
const POINTS: Record<string, (duration: number) => number> = {
  before: () => -3 * MIN,
  h1: () => HOUR,
  h3: () => 3 * HOUR,
  h6: () => 6 * HOUR,
  h9: () => 9 * HOUR,
  last: (d) => d - MIN,
  done: (d) => d + MIN,
};

export async function startRehearsal(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  if (data.actions.length > 0 && !data.settings.rehearsal) back('err', R.blocked);
  if (!data.teams.some((t) => !t.archived && data.runners.some((r) => r.teamId === t.id && !r.archived))) back('err', R.needTeams);

  const real = data.settings.realTimes ?? { startAt: data.settings.startAt, endAt: data.settings.endAt };
  const duration = real.endAt - real.startAt;
  const elapsed = (POINTS[String(form.get('point'))] ?? POINTS.h3)(duration);
  const now = Date.now();
  const startAt = now - elapsed;
  const settings = { ...data.settings, startAt, endAt: startAt + duration };

  await store.wipeRace();
  await store.saveSettings({ startAt, endAt: settings.endAt, rehearsal: true, realTimes: real, epoch: now, screen: { ...data.settings.screen, podiumAt: null, forced: null, banner: null } });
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
  await store.wipeRace();
  await store.saveSettings({
    rehearsal: false, realTimes: null, epoch: Date.now(),
    ...(settings.realTimes ? { startAt: settings.realTimes.startAt, endAt: settings.realTimes.endAt } : {}),
    screen: { ...settings.screen, podiumAt: null, forced: null, banner: null },
  });
  back('ok', R.wiped);
}
