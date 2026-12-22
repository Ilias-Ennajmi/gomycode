'use server';

import { redirect } from 'next/navigation';
import { clientIpHash, closeSession, hashCode, openSession, safeNext } from '@/core/session';
import { getStore } from '@/core/store';
import type { Role } from '@/core/token';

const HOME: Record<Role, string> = { admin: '/admin/course', referee: '/arbitre' };
const LOGIN: Record<Role, string> = { admin: '/admin/login', referee: '/arbitre/login' };

async function login(role: Role, form: FormData): Promise<never> {
  const secret = String(form.get('secret') ?? '').trim();
  const res = await getStore().checkSecret(role, secret, await clientIpHash());
  const next = role === 'admin' ? safeNext(form.get('next')) : null;
  if (res !== 'ok') redirect(`${LOGIN[role]}?err=${res}${next ? `&next=${encodeURIComponent(next)}` : ''}`);
  await openSession(role);
  redirect(next ?? HOME[role]);
}

export async function loginAdmin(form: FormData) {
  await login('admin', form);
}

/** L'arbitre tape son code personnel : le code dit qui il est et quel tapis il tient. */
export async function loginReferee(form: FormData) {
  const code = String(form.get('secret') ?? '').replace(/\D/g, '');
  const store = getStore();
  const res = await store.checkRefereeCode(hashCode(code), await clientIpHash());
  if (res.result !== 'ok') redirect(`/arbitre/login?err=${res.result}`);
  const referee = (await store.load()).referees.find((r) => r.id === res.refereeId);
  if (!referee) redirect('/arbitre/login?err=bad');
  await openSession('referee', `${referee.id}:${referee.gen}`);
  redirect('/arbitre');
}

export async function logoutAdmin() {
  await closeSession('admin');
  redirect('/admin/login');
}

export async function logoutReferee() {
  await closeSession('referee');
  redirect('/arbitre/login');
}
