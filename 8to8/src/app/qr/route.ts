import QRCode from 'qrcode';
import { publicUrl } from '@/core/origin';

/** QR code qui mène à la page de suivi pour les téléphones. */
export async function GET(req: Request) {
  const url = publicUrl(req.headers, '/suivi');
  if (!url) return new Response('Introuvable', { status: 404 });
  const svg = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#00003c', light: '#ffffff' } });
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' } });
}
