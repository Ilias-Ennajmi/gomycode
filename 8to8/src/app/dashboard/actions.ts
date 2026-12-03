'use server';

import { randomUUID } from 'node:crypto';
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
