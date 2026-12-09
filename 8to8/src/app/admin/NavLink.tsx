'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Lien du menu, mis en évidence sur la page ouverte (et ses sous-pages). */
export function NavLink({ href, exact, also, children }: { href: string; exact?: boolean; also?: string; children: React.ReactNode }) {
  const path = usePathname() ?? '';
  const on = exact ? path === href : path === href || path.startsWith(`${href}/`) || (also !== undefined && path.startsWith(also));
  return <Link href={href} aria-current={on ? 'page' : undefined}>{children}</Link>;
}
