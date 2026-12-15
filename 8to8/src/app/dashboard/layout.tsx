import Link from 'next/link';
import { fr } from '@/core/fr';
import { requireRole } from '@/core/session';
import { Shell } from '../admin/Shell';
import './dashboard.css';

export const metadata = { title: `${fr.dash.title} · 8 to 8` };
export const dynamic = 'force-dynamic';

const D = fr.dash;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireRole('admin');
  return (
    <Shell wide>
      <nav className="dash-nav">
        <Link href="/dashboard">{D.nav.live}</Link>
        <Link href="/dashboard/arbitres">{D.refs.nav}</Link>
        <Link href="/dashboard/journal">{D.nav.journal}</Link>
        <Link href="/dashboard/coureurs">{fr.share.runnersNav}</Link>
        <Link href="/dashboard/resultats">{D.nav.results}</Link>
        <Link href="/dashboard/synthese">{D.nav.summary}</Link>
        <Link href="/dashboard/feuilles">{D.nav.sheets}</Link>
      </nav>
      {children}
    </Shell>
  );
}
