import { fr } from '@/core/fr';
import type { Settings } from '@/core/types';

/** ASICS à gauche, « 8 to 8 » au centre, Planet Sport à droite. */
export function Header({ brand }: { brand: Settings['brand'] | null }) {
  return (
    <header className="head">
      <img className="head-logo head-asics" src={brand?.asicsId ? `/img/${brand.asicsId}` : '/brand/asics-white.png'} alt="ASICS" />
      <h1 className="head-title">
        <span>8</span>
        <em>to</em>
        <span>8</span>
      </h1>
      <img className="head-logo head-planet" src={brand?.planetId ? `/img/${brand.planetId}` : '/brand/planet-sport-white.png'} alt="Planet Sport" />
      <span className="sr-only">{fr.title}</span>
    </header>
  );
}
