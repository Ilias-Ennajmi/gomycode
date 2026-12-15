import Link from 'next/link';
import { fr } from '@/core/fr';
import { loadForRequest } from '@/core/load';
import { logoutAdmin } from '../auth';
import { NavLink } from './NavLink';
import './admin.css';

const N = fr.admin.nav;

/** En-tête commun au back-office et au tableau de bord. */
export async function Shell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const { settings } = await loadForRequest();
  return (
    <div className="adm">
      <header className="adm-head">
        <div className="adm-top">
          <Link href="/admin/jour-j" className="adm-brand">
            <img src="/brand/asics-white.png" alt="ASICS" />
            <strong>8 to 8</strong>
          </Link>
          <nav aria-label={N.live}>
            <NavLink href="/admin/jour-j">{N.hub}</NavLink>
            <NavLink href="/dashboard">{N.dashboard}</NavLink>
            <NavLink href="/admin/performances" newTab={N.newTab}>{N.perf}</NavLink>
            <NavLink href="/arbitre" newTab={N.newTab}>{N.referee}</NavLink>
            <NavLink href="/admin/regie" newTab={N.newTab}>{N.director}</NavLink>
            <NavLink href="/ecran" newTab={N.newTab}>{N.screen}</NavLink>
          </nav>
          {settings.rehearsal && <Link href="/admin/test" className="chip-rehearsal">{fr.common.rehearsal}</Link>}
          <div className="adm-tools">
            <NavLink href="/admin/test">{N.test}</NavLink>
          </div>
          <form action={logoutAdmin}><button className="b b-text b-on-dark">{fr.common.logout}</button></form>
        </div>
        <nav className="adm-setup" aria-label={N.setup}>
          <span className="adm-setup-label">{N.setup}</span>
          <NavLink href="/admin" exact also="/admin/equipes/">{N.teams}</NavLink>
          <NavLink href="/admin/arbitres">{N.referees}</NavLink>
          <NavLink href="/admin/medias">{N.media}</NavLink>
          <NavLink href="/admin/imprimer">{N.print}</NavLink>
          <NavLink href="/admin/reglages">{N.settings}</NavLink>
        </nav>
      </header>
      <main className={wide ? 'adm-main wide' : 'adm-main'}>{children}</main>
    </div>
  );
}
