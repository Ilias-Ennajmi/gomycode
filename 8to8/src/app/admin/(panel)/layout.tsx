import { fr } from '@/core/fr';
import { requireRole } from '@/core/session';
import { Shell } from '../Shell';

export const metadata = { title: `${fr.admin.title} · 8 to 8` };
export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await requireRole('admin');
  return <Shell>{children}</Shell>;
}
