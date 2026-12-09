import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { hasRole } from '@/core/session';
import { loginAdmin } from '../../auth';
import { LoginCard } from '../../LoginCard';

export const metadata = { title: `${fr.login.adminTitle}` };

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  if (await hasRole('admin')) redirect('/admin/jour-j');
  const { err } = await searchParams;
  return <LoginCard title={fr.login.adminTitle} label={fr.login.password}  action={loginAdmin} err={err} />;
}
