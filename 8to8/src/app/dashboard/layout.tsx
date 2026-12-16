import { fr } from '@/core/fr';
import { requireRole } from '@/core/session';
import { NavLink } from '../admin/NavLink';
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
        <NavLink href="/dashboard" exact>{D.nav.live}</NavLink>
        <NavLink href="/dashboard/arbitres">{D.refs.nav}</NavLink>
        <NavLink href="/dashboard/journal">{D.nav.journal}</NavLink>
        <NavLink href="/dashboard/coureurs">{fr.share.runnersNav}</NavLink>
        <NavLink href="/dashboard/resultats">{D.nav.results}</NavLink>
        <NavLink href="/dashboard/synthese">{D.nav.summary}</NavLink>
        <NavLink href="/dashboard/feuilles">{D.nav.sheets}</NavLink>
      </nav>
      {children}
    </Shell>
  );
}
