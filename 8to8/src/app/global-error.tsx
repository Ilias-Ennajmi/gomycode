'use client';

import { useEffect } from 'react';

/** Dernier filet : une page aux couleurs de la course qui se recharge, jamais un message technique. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    const retry = setTimeout(reset, 4000);
    const reload = setTimeout(() => window.location.reload(), 20_000);
    return () => {
      clearTimeout(retry);
      clearTimeout(reload);
    };
  }, [reset]);
  return (
    <html lang="fr">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#00003c', color: '#fff', font: 'italic 800 12vw/1 "Arial Narrow", Impact, sans-serif' }}>
        8 TO 8
      </body>
    </html>
  );
}
