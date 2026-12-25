import { covers } from './referees';
import type { Actor } from './session';
import type { RaceData } from './types';

/**
 * Numéro au format international, chiffres seuls (212612345678), ou `null` s'il est illisible.
 * Les numéros marocains saisis à la locale (06…, 07…, 05…) reçoivent l'indicatif 212.
 */
export function internationalDigits(phone: string): string | null {
  const raw = phone.trim();
  let d = raw.replace(/[^\d]/g, '');
  if (raw.startsWith('+')) { /* déjà international */ }
  else if (d.startsWith('00')) d = d.slice(2);
  else if (/^0[5-7]\d{8}$/.test(d)) d = `212${d.slice(1)}`;
  else if (/^[5-7]\d{8}$/.test(d)) d = `212${d}`;
  return /^\d{8,15}$/.test(d) ? d : null;
}

/** Liens d'appel et de message WhatsApp, le message déjà écrit. */
export function phoneLinks(phone: string, message: string): { tel: string; whatsapp: string } | null {
  const d = internationalDigits(phone);
  if (!d) return null;
  return { tel: `tel:+${d}`, whatsapp: `https://wa.me/${d}?text=${encodeURIComponent(message)}` };
}

/** Le téléphone d'un coureur, pour l'arbitre de son tapis ou l'organisateur seulement. */
export function runnerPhoneFor(data: RaceData, actor: Actor | null, runnerId: string): { status: number; phone?: string } {
  if (actor === null) return { status: 401 };
  const r = data.runners.find((x) => x.id === runnerId && !x.archived);
  if (!r) return { status: 404 };
  if (actor.role === 'referee' && !covers(actor.referee, r.teamId)) return { status: 403 };
  if (!r.phone) return { status: 404 };
  return { status: 200, phone: r.phone };
}
