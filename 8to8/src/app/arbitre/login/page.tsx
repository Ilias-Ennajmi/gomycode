import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { hasRole } from '@/core/session';
import { loginReferee } from '../../auth';
import { LoginCard } from '../../LoginCard';
import { ClearCode } from './ClearCode';

export const metadata = { title: `${fr.login.refereeTitle}` };

export default async function ArbitreLogin({ searchParams }: { searchParams: Promise<{ err?: string; code?: string }> }) {
  if (await hasRole('referee')) redirect('/arbitre');
  const { err, code } = await searchParams;
  return (
    <>
      <LoginCard title={fr.login.refereeTitle} label={fr.login.pin} pin action={loginReferee} err={err} value={/^\d{6}$/.test(code ?? '') ? code : undefined} />
      <ClearCode />
    </>
  );
}
