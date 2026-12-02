'use client';

import { useEffect } from 'react';
import './ecran.css';

/** Si l'écran public plante, le public ne voit que les couleurs de la course, et la page se relance seule. */
export default function EcranError({ reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    const retry = setTimeout(reset, 4000);
    const reload = setTimeout(() => window.location.reload(), 20_000);
    return () => {
      clearTimeout(retry);
      clearTimeout(reload);
    };
  }, [reset]);
  return (
    <div className="ecran ecran-fallback">
      <img src="/brand/asics-white.png" alt="ASICS" />
      <strong>8 <em>to</em> 8</strong>
      <img src="/brand/planet-sport-white.png" alt="Planet Sport" />
    </div>
  );
}
