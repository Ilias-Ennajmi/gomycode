import QRCode from 'qrcode';
import { publicUrl } from '@/core/origin';
import { hasRole } from '@/core/session';

/**
 * QR code vers la page de suivi pour les téléphones. Avec `?arbitre=123456`, réservé à l'organisateur :
 * la page de connexion de l'arbitre, son code déjà rempli.
 */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get('arbitre');
  const forReferee = code !== null;
  if (forReferee && (!/^\d{6}$/.test(code) || !(await hasRole('admin')))) return new Response('Non autorisé', { status: 401 });
  const url = publicUrl(req.headers, forReferee ? `/arbitre/login?code=${code}` : '/suivi');
  if (!url) return new Response('Introuvable', { status: 404 });
  const svg = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#00003c', light: '#ffffff' } });
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': forReferee ? 'no-store' : 'public, max-age=3600' } });
}
