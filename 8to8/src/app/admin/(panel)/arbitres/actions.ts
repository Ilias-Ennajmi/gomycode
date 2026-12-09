'use server';

import { randomInt, randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { hashCode, requireRole, sealSecret } from '@/core/session';
import { getStore } from '@/core/store';
import type { Referee } from '@/core/types';

const A = fr.admin.referees;
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

function back(query: string): never {
  revalidatePath('/admin', 'layout');
  redirect(`/admin/arbitres?${query}`);
}
/** Le code tout neuf voyage dans un cookie de deux minutes, pas dans l'adresse : il ne reste ni dans l'historique ni dans les journaux. */
async function show(id: string, code: string): Promise<never> {
  (await cookies()).set('e8_code', `${id}:${code}`, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/admin/arbitres', maxAge: 120 });
  back('shown=1');
}
const ok = (): never => back(`ok=${encodeURIComponent(fr.admin.saved)}`);
const err = (m: string): never => back(`err=${encodeURIComponent(m)}`);

/** Un code à six chiffres qu'aucun autre arbitre n'a. Il n'est montré qu'une fois ; seule son empreinte est gardée. */
function freshCode(others: Referee[]): { code: string; codeHash: string; codeSeal: string } {
  const used = new Set(others.map((r) => r.codeHash));
  for (;;) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const codeHash = hashCode(code);
    // La copie chiffrée permet à la page Jour J de remontrer le code ; l'empreinte reste seule juge à la connexion.
    if (!used.has(codeHash)) return { code, codeHash, codeSeal: sealSecret(code) };
  }
}

export async function createReferee(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const name = str(form, 'name');
  const teamId = str(form, 'teamId');
  if (name.length < 1 || name.length > 40) err(A.errName);
  if (!data.teams.some((t) => t.id === teamId && !t.archived)) err(A.errTeam);
  const { code, codeHash, codeSeal } = freshCode(data.referees);
  const id = randomUUID();
  await store.saveReferee({ id, name, teamId, codeHash, codeSeal, active: true, sort: data.referees.length, gen: 1 });
  await show(id, code);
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
  // Changement de tapis : ses saisies d'avant, peut-être encore dans son téléphone, restent recevables.
  const moved = teamId !== ref.teamId ? { prevTeamId: ref.teamId, movedAt: Date.now() } : {};
  await store.saveReferee({ ...ref, name, teamId, ...moved });
  ok();
}

export async function regenerateCode(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const r = data.referees.find((x) => x.id === str(form, 'id'));
  if (!r) err(A.errGone);
  const ref = r as Referee;
  const { code, codeHash, codeSeal } = freshCode(data.referees.filter((x) => x.id !== ref.id));
  await store.saveReferee({ ...ref, codeHash, codeSeal, gen: ref.gen + 1 });
  // Depuis la page Jour J : on y revient, le nouveau code s'y affiche déjà.
  if (str(form, 'back') === 'jourj') {
    revalidatePath('/admin', 'layout');
    redirect(`/admin/jour-j?ok=${encodeURIComponent(A.regenerated(ref.name))}#arbitre-${ref.id}`);
  }
  await show(ref.id, code);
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
