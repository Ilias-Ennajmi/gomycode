'use server';

import { redirect } from 'next/navigation';
import { clientIpHash, closeSession, openSession } from '@/core/session';
import { getStore } from '@/core/store';
import type { Role } from '@/core/token';

const HOME: Record<Role, string> = { admin: '/admin', referee: '/arbitre' };
const LOGIN: Record<Role, string> = { admin: '/admin/login', referee: '/arbitre/login' };

async function login(role: Role, form: FormData): Promise<never> {
  const secret = String(form.get('secret') ?? '').trim();
  const res = await getStore().checkSecret(role, secret, await clientIpHash());
  if (res !== 'ok') redirect(`${LOGIN[role]}?err=${res}`);
  await openSession(role);
  redirect(HOME[role]);
}

export async function loginAdmin(form: FormData) {
  await login('admin', form);
}

export async function loginReferee(form: FormData) {
  await login('referee', form);
}

export async function logoutAdmin() {
  await closeSession('admin');
  redirect('/admin/login');
}

export async function logoutReferee() {
  await closeSession('referee');
  redirect('/arbitre/login');
}
