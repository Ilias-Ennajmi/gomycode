/** Distances par la route, arrondies : elles servent d'image, pas de mesure. */
export const ROUTES: { from: string; to: string; km: number }[] = [
  { from: 'Rabat', to: 'Kénitra', km: 40 },
  { from: 'Fès', to: 'Meknès', km: 65 },
  { from: 'Casablanca', to: 'Rabat', km: 87 },
  { from: 'Casablanca', to: 'El Jadida', km: 100 },
  { from: 'Marrakech', to: 'Essaouira', km: 190 },
  { from: 'Rabat', to: 'Fès', km: 205 },
  { from: 'Casablanca', to: 'Marrakech', km: 240 },
  { from: 'Rabat', to: 'Tanger', km: 250 },
  { from: 'Casablanca', to: 'Fès', km: 295 },
  { from: 'Casablanca', to: 'Tanger', km: 340 },
  { from: 'Casablanca', to: 'Agadir', km: 460 },
  { from: 'Marrakech', to: 'Fès', km: 530 },
  { from: 'Tanger', to: 'Marrakech', km: 575 },
  { from: 'Casablanca', to: 'Oujda', km: 630 },
  { from: 'Tanger', to: 'Agadir', km: 800 },
  { from: 'Tanger', to: 'Laâyoune', km: 1440 },
];

/** Le plus long trajet déjà couvert par la distance donnée (en décamètres), ou `null`. */
export function comparison(dam: number): { from: string; to: string; km: number } | null {
  let best: (typeof ROUTES)[number] | null = null;
  for (const r of ROUTES) if (r.km * 100 <= dam && (!best || r.km > best.km)) best = r;
  return best;
}
