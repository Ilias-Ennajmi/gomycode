import Link from 'next/link';
import { fr } from '@/core/fr';
import { requireRole } from '@/core/session';
import { getStore } from '@/core/store';
import { logoutAdmin } from '../../auth';
import '../admin.css';

export const metadata = { title: `${fr.admin.title} · 8 to 8` };
export const dynamic = 'force-dynamic';

const N = fr.admin.nav;

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await requireRole('admin');
  const { settings } = await getStore().load();
  return (
    <div className="adm">
      <header className="adm-top">
        <Link href="/admin" className="adm-brand">
          <img src="/brand/asics-white.png" alt="ASICS" />
          <strong>8 to 8</strong>
        </Link>
        <nav>
          <Link href="/admin">{N.teams}</Link>
          <Link href="/admin/reglages">{N.settings}</Link>
          <Link href="/admin/medias">{N.media}</Link>
          <Link href="/admin/regie">{N.director}</Link>
          <Link href="/admin/repetition">{N.rehearsal}</Link>
          <span className="adm-sep" />
          <Link href="/dashboard">{N.dashboard}</Link>
          <Link href="/arbitre">{N.referee}</Link>
          <a href="/ecran" target="_blank" rel="noreferrer">{N.screen}</a>
        </nav>
        {settings.rehearsal && <span className="chip-rehearsal">{fr.common.rehearsal}</span>}
        <form action={logoutAdmin}><button className="b b-text b-on-dark">{fr.common.logout}</button></form>
      </header>
      <main className="adm-main">{children}</main>
    </div>
  );
}
