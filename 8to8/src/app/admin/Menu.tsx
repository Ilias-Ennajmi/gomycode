'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** Menu déroulant du bandeau : se referme à chaque changement de page et au clic ailleurs. */
export function Menu({ label, paths, children }: { label: React.ReactNode; paths?: string[]; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname() ?? '';
  const on = paths?.some((p) => (p.endsWith('$') ? path === p.slice(0, -1) : path === p || path.startsWith(`${p}/`))) ?? false;
  useEffect(() => { ref.current?.removeAttribute('open'); }, [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) ref.current.removeAttribute('open'); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  return (
    <details ref={ref} className="adm-menu" data-on={on || undefined}>
      <summary>{label} <span aria-hidden>▾</span></summary>
      <div className="adm-menu-list" onClick={() => ref.current?.removeAttribute('open')}>{children}</div>
    </details>
  );
}
