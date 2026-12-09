'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Lien du menu, mis en évidence sur la page ouverte (et ses sous-pages). `newTab` : les outils qu'on garde ouverts
 * pendant la course s'ouvrent à côté, pour laisser le tableau de bord dans l'onglet principal.
 */
export function NavLink({ href, exact, also, newTab, children }: { href: string; exact?: boolean; also?: string; newTab?: string; children: React.ReactNode }) {
  const path = usePathname() ?? '';
  const on = exact ? path === href : path === href || path.startsWith(`${href}/`) || (also !== undefined && path.startsWith(also));
  if (newTab) {
    return (
      <a href={href} target="_blank" rel="noreferrer" title={newTab} aria-current={on ? 'page' : undefined}>
        {children} <span aria-hidden>↗</span>
      </a>
    );
  }
  return <Link href={href} aria-current={on ? 'page' : undefined}>{children}</Link>;
}
