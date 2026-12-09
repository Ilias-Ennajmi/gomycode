import Link from 'next/link';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { logoutAdmin } from '../auth';
import { NavLink } from './NavLink';
import './admin.css';

const N = fr.admin.nav;

/** En-tête commun au back-office et au tableau de bord. */
export async function Shell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const { settings } = await getStore().load();
  return (
    <div className="adm">
      <header className="adm-top">
        <Link href="/admin/jour-j" className="adm-brand">
          <img src="/brand/asics-white.png" alt="ASICS" />
          <strong>8 to 8</strong>
        </Link>
        <nav>
          <NavLink href="/admin/jour-j">{N.hub}</NavLink>
          <NavLink href="/dashboard">{N.dashboard}</NavLink>
          <NavLink href="/arbitre">{N.referee}</NavLink>
          <a href="/ecran" target="_blank" rel="noreferrer">{N.screen} ↗</a>
          <span className="adm-sep" />
          <NavLink href="/admin" exact also="/admin/equipes/">{N.teams}</NavLink>
          <NavLink href="/admin/arbitres">{N.referees}</NavLink>
          <NavLink href="/admin/regie">{N.director}</NavLink>
          <NavLink href="/admin/imprimer">{N.print}</NavLink>
        </nav>
        {settings.rehearsal && <span className="chip-rehearsal">{fr.common.rehearsal}</span>}
        <div className="adm-tools">
          <NavLink href="/admin/reglages">{N.settings}</NavLink>
          <NavLink href="/admin/test">{N.test}</NavLink>
        </div>
        <form action={logoutAdmin}><button className="b b-text b-on-dark">{fr.common.logout}</button></form>
      </header>
      <main className={wide ? 'adm-main wide' : 'adm-main'}>{children}</main>
    </div>
  );
}
