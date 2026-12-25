import QRCode from 'qrcode';
import { publicUrl } from '@/core/origin';
import { hasRole } from '@/core/session';

/** Pages dont la page Jour J montre le QR code. Rien de secret : chacune demande son mot de passe ou son code. */
const PAGES: Record<string, string> = {
  suivi: '/suivi',
  ecran: '/ecran',
  arbitre: '/arbitre/login',
  dashboard: '/dashboard',
  telecommande: '/admin/telecommande',
  admin: '/admin',
};

/**
 * QR code vers la page de suivi pour les téléphones, ou vers une des pages ci-dessus avec `?page=`.
 * Avec `?arbitre=123456`, réservé à l'organisateur : la page de connexion de l'arbitre, son code déjà rempli.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const code = q.get('arbitre');
  const page = q.get('page');
  const forReferee = code !== null;
  // Passer le relais : le QR code ouvre la page d'arbitrage du remplaçant sur ce tapis. Rien de secret.
  const relay = q.get('relais');
  if (relay !== null) {
    if (!/^[A-Za-z0-9-]{1,64}$/.test(relay)) return new Response('Introuvable', { status: 404 });
    const to = publicUrl(req.headers, `/arbitre?prendre=${relay}`);
    if (!to) return new Response('Introuvable', { status: 404 });
    const svg = await QRCode.toString(to, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#00003c', light: '#ffffff' } });
    return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
  }
  if (forReferee && (!/^\d{6}$/.test(code) || !(await hasRole('admin')))) return new Response('Non autorisé', { status: 401 });
  if (page !== null && !Object.hasOwn(PAGES, page)) return new Response('Introuvable', { status: 404 });
  const url = publicUrl(req.headers, forReferee ? `/arbitre/login?code=${code}` : PAGES[page ?? 'suivi']);
  if (!url) return new Response('Introuvable', { status: 404 });
  const svg = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#00003c', light: '#ffffff' } });
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': forReferee ? 'no-store' : 'public, max-age=3600' } });
}
