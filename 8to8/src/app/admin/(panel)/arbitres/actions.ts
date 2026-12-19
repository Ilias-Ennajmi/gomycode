'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { postActions } from '@/core/api';
import { fr } from '@/core/fr';
import { swapPosts } from '@/core/referees';
import { hashCode, requireRole, sealSecret } from '@/core/session';
import { getStore } from '@/core/store';
import type { Referee } from '@/core/types';
import { freshCode } from '../../codes';

const A = fr.admin.referees;
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

function back(query: string): never {
  revalidatePath('/admin', 'layout');
  redirect(`/admin/arbitres?${query}`);
}
/** Retour sur la ligne de l'arbitre, où son code (relu depuis sa copie chiffrée) s'affiche déjà. */
function showRow(id: string, message: string): never {
  revalidatePath('/admin', 'layout');
  redirect(`/admin/arbitres?ok=${encodeURIComponent(message)}#arbitre-${id}`);
}
const ok = (): never => back(`ok=${encodeURIComponent(fr.admin.saved)}`);
const err = (m: string): never => back(`err=${encodeURIComponent(m)}`);

export async function createReferee(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const name = str(form, 'name');
  const teamId = str(form, 'teamId');
  if (name.length < 1 || name.length > 40) err(A.errName);
  if (!data.teams.some((t) => t.id === teamId && !t.archived)) err(A.errTeam);
  const { codeHash, codeSeal } = freshCode(data.referees);
  const id = randomUUID();
  await store.saveReferee({ id, name, teamId, reserve: form.get('reserve') === '1', codeHash, codeSeal, active: true, sort: data.referees.length, gen: 1 });
  showRow(id, A.created(name));
}

export async function updateReferee(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const r = data.referees.find((x) => x.id === str(form, 'id'));
  if (!r) err(A.errGone);
  const ref = r as Referee;
  const name = str(form, 'name');
  const teamId = str(form, 'teamId');
  if (name.length < 1 || name.length > 40) err(A.errName);
  if (!data.teams.some((t) => t.id === teamId)) err(A.errTeam);
  const live = new Set(data.teams.filter((t) => !t.archived).map((t) => t.id));
  const extraTeamIds = [...new Set(form.getAll('extra').map(String))].filter((id) => live.has(id) && id !== teamId);
  // Code choisi à la main (facile à dicter) : six chiffres, jamais celui d'un autre arbitre.
  const code = str(form, 'code').replace(/\s/g, '');
  let codeChange: Partial<Referee> = {};
  if (code) {
    if (!/^\d{6}$/.test(code)) err(A.errCode);
    const codeHash = hashCode(code);
    if (data.referees.some((x) => x.id !== ref.id && x.codeHash === codeHash)) err(A.errCodeUsed);
    if (codeHash !== ref.codeHash) codeChange = { codeHash, codeSeal: sealSecret(code), gen: ref.gen + 1 };
  }
  // Changement de tapis : ses saisies d'avant, peut-être encore dans son téléphone, restent recevables.
  const moved = teamId !== ref.teamId ? { prevTeamId: ref.teamId, movedAt: Date.now() } : {};
  await store.saveReferee({ ...ref, name, teamId, extraTeamIds, reserve: form.get('reserve') === '1', ...moved, ...codeChange });
  showRow(ref.id, A.saved(name));
}

export async function regenerateCode(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const r = data.referees.find((x) => x.id === str(form, 'id'));
  if (!r) err(A.errGone);
  const ref = r as Referee;
  const { codeHash, codeSeal } = freshCode(data.referees.filter((x) => x.id !== ref.id));
  await store.saveReferee({ ...ref, codeHash, codeSeal, gen: ref.gen + 1 });
  showRow(ref.id, A.regenerated(ref.name));
}

export async function setRefereeActive(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const r = (await store.load()).referees.find((x) => x.id === str(form, 'id'));
  if (!r) err(A.errGone);
  const ref = r as Referee;
  const active = str(form, 'active') === '1';
  await store.saveReferee({ ...ref, active, deactivatedAt: active ? null : Date.now() });
  ok();
}

export async function deleteReferee(form: FormData) {
  await requireRole('admin');
  await getStore().remove('referee', str(form, 'id'));
  ok();
}

/**
 * Nouveaux codes pour tous les arbitres actifs, d'un coup, pour imprimer leurs cartes. Les codes voyagent
 * dans un cookie de dix minutes réservé à cette page ; seules leurs empreintes sont gardées en base.
 */
export async function printAllCards(form: FormData) {
  await requireRole('admin');
  if (str(form, 'confirm') !== '1') err(A.cards.confirmNeeded);
  const store = getStore();
  const data = await store.load();
  const active = data.referees.filter((r) => r.active);
  if (active.length === 0) err(A.cards.none);
  let pool = data.referees.filter((r) => !r.active);
  const issued: [string, string][] = [];
  for (const r of active) {
    const { code, codeHash, codeSeal } = freshCode(pool);
    const next = { ...r, codeHash, codeSeal, gen: r.gen + 1 };
    pool = [...pool, next];
    await store.saveReferee(next);
    issued.push([r.id, code]);
  }
  (await cookies()).set('e8_cards', issued.map(([id, c]) => `${id}:${c}`).join(','), {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/admin/arbitres', maxAge: 600,
  });
  revalidatePath('/admin', 'layout');
  redirect('/admin/arbitres/cartes');
}

/** Met un arbitre au tapis depuis la page Arbitres : même effet que le relais passé depuis son téléphone. */
export async function putOnDuty(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const holderId = str(form, 'holderId');
  const teamId = str(form, 'teamId');
  const ref = data.referees.find((r) => r.id === holderId);
  const team = data.teams.find((t) => t.id === teamId);
  if (!ref || !team) err(A.errGone);
  const res = await postActions(store, { role: 'admin' }, { epoch: data.settings.epoch ?? 0, actions: [{ id: randomUUID(), at: Date.now(), device: 'back-office', kind: 'duty', teamId, holderId }] }, Date.now());
  if (res.status !== 200) err(fr.dash.dutyBad);
  showRow(holderId, fr.dash.dutySet(ref?.name ?? '', team?.treadmill ?? 0));
}

/** Échange de poste entre deux arbitres : tapis, rôle et tapis de secours. Chacun garde son nom et son code. */
export async function swapReferees(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const a = data.referees.find((r) => r.id === str(form, 'id'));
  const b = data.referees.find((r) => r.id === str(form, 'withId'));
  if (!a || !b || a.id === b.id) err(A.errGone);
  const [na, nb] = swapPosts(a as Referee, b as Referee, Date.now());
  await store.saveReferee(na);
  await store.saveReferee(nb);
  showRow(na.id, A.swapped(na.name, nb.name));
}
