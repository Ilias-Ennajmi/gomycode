import Link from 'next/link';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { logoutAdmin } from '../auth';
import './admin.css';

const N = fr.admin.nav;

/** En-tête commun au back-office et au tableau de bord. */
export async function Shell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const { settings } = await getStore().load();
  return (
    <div className="adm">
      <header className="adm-top">
        <Link href="/admin" className="adm-brand">
          <img src="/brand/asics-white.png" alt="ASICS" />
          <strong>8 to 8</strong>
        </Link>
        <nav>
          <Link href="/admin/jour-j" className="adm-hub">{N.hub}</Link>
          <Link href="/dashboard">{N.dashboard}</Link>
          <Link href="/arbitre">{N.referee}</Link>
          <a href="/ecran" target="_blank" rel="noreferrer">{N.screen}</a>
          <span className="adm-sep" />
          <Link href="/admin">{N.teams}</Link>
          <Link href="/admin/import">{fr.importer.nav}</Link>
          <Link href="/admin/arbitres">{N.referees}</Link>
          <Link href="/admin/reglages">{N.settings}</Link>
          <Link href="/admin/regie">{N.director}</Link>
          <Link href="/admin/telecommande">{N.remote}</Link>
          <Link href="/admin/medias">{N.media}</Link>
        </nav>
        {settings.rehearsal && <span className="chip-rehearsal">{fr.common.rehearsal}</span>}
        <form action={logoutAdmin}><button className="b b-text b-on-dark">{fr.common.logout}</button></form>
      </header>
      <main className={wide ? 'adm-main wide' : 'adm-main'}>{children}</main>
    </div>
  );
}
