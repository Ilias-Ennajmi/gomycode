'use client';
import { useEffect } from 'react';

/** Le code du QR a déjà rempli le champ : on le retire de l'adresse pour qu'il ne reste ni à l'écran ni dans l'historique. */
export function ClearCode() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('code')) return;
    url.searchParams.delete('code');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []);
  return null;
}
