'use client';

import { useEffect } from 'react';

/** Installe le service worker qui garde la page de l'arbitre disponible hors ligne. */
export function RegisterSw() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/arbitre' })
      // À chaque ouverture en ligne, la copie hors ligne est refaite : elle suit les mises à jour du site.
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.active?.postMessage('precache'))
      .catch(() => {
        // Sans service worker la page marche quand même ; seul le rechargement hors ligne manque.
      });
  }, []);
  return null;
}
