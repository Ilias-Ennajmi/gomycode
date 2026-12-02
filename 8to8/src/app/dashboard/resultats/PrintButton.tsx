'use client';

import { fr } from '@/core/fr';

export function PrintButton() {
  return <button className="b b-main no-print" onClick={() => window.print()}>{fr.dash.print}</button>;
}
