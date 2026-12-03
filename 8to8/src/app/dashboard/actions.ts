'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { postActions } from '@/core/api';
import { fr } from '@/core/fr';
import { parseKm } from '@/core/km';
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
