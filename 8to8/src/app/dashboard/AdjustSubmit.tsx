'use client';

import { useFormStatus } from 'react-dom';
import { fr } from '@/core/fr';

const D = fr.dash;

/** Envoi d'un ajustement : demande « +2,0 km à Casa Pulse ? » avant de toucher au classement. */
export function AdjustSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      className="b b-main"
      disabled={pending}
      onClick={(e) => {
        const form = e.currentTarget.form;
        if (!form || !form.checkValidity()) return;
        const sel = form.elements.namedItem('teamId') as HTMLSelectElement | null;
        const km = (form.elements.namedItem('km') as HTMLInputElement | null)?.value.trim() ?? '';
        const team = sel?.selectedOptions[0]?.textContent ?? '';
        const signed = km.startsWith('-') || km.startsWith('+') ? km : `+${km}`;
        if (!window.confirm(D.adjustAsk(signed, team))) e.preventDefault();
      }}
    >
      {pending ? '…' : D.adjustAdd}
    </button>
  );
}
