import { fr } from '@/core/fr';
import { requireRole } from '@/core/session';
import { Shell } from '../Shell';

export const metadata = { title: `${fr.perf.title} · 8 to 8` };
export const dynamic = 'force-dynamic';

/** Pleine largeur : les tableaux des coureurs ont beaucoup de colonnes. */
export default async function PerformancesLayout({ children }: { children: React.ReactNode }) {
  await requireRole('admin');
  return <Shell wide>{children}</Shell>;
}
