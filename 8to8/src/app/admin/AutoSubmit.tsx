'use client';

import { useEffect } from 'react';

/** Enregistre le formulaire `formId` dès qu'un de ses champs change (case cochée, nombre quitté). */
export function AutoSubmit({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    const onChange = (e: Event) => {
      const el = e.target as HTMLInputElement | null;
      if (el?.form === form) form.requestSubmit();
    };
    document.addEventListener('change', onChange);
    return () => document.removeEventListener('change', onChange);
  }, [formId]);
  return null;
}
