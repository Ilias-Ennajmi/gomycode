'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { clientIpHash, requireRole, sealSecret } from '@/core/session';
import { getStore } from '@/core/store';

const H = fr.hub;

/**
 * Garde sur la page Jour J une copie chiffrée du mot de passe actuel. Il est vérifié d'abord, avec le même
 * compteur d'essais que la connexion : on ne peut pas s'en servir pour deviner le mot de passe.
 */
export async function rememberPassword(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const v = String(form.get('password') ?? '').trim();
  const res = await store.checkSecret('admin', v, await clientIpHash());
  const to = (k: 'ok' | 'err', m: string): never => {
    revalidatePath('/admin/jour-j');
    redirect(`/admin/jour-j?${k}=${encodeURIComponent(m)}#mot-de-passe`);
  };
  if (res === 'rate') to('err', H.passwordRate);
  if (res !== 'ok') to('err', H.passwordBad);
  await store.saveSettings({ vault: { admin: sealSecret(v) } });
  to('ok', H.passwordSaved);
}
