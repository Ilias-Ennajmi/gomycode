import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { hasRole, safeNext } from '@/core/session';
import { loginAdmin } from '../../auth';
import { LoginCard } from '../../LoginCard';

export const metadata = { title: `${fr.login.adminTitle}` };

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ err?: string; next?: string }> }) {
  const { err, next } = await searchParams;
  const back = safeNext(next);
  if (await hasRole('admin')) redirect(back ?? '/admin/course');
  return <LoginCard title={fr.login.adminTitle} label={fr.login.password} action={loginAdmin} err={err} next={back ?? undefined} />;
}
