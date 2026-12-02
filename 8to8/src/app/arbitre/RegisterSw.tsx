'use client';

import { useEffect } from 'react';

/** Installe le service worker qui garde la page de l'arbitre disponible hors ligne. */
export function RegisterSw() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/arbitre' }).catch(() => {
      // Sans service worker la page marche quand même ; seul le rechargement hors ligne manque.
    });
  }, []);
  return null;
}
