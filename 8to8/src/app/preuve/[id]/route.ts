import { hasRole } from '@/core/session';
import { getStore } from '@/core/store';

export const dynamic = 'force-dynamic';

/** Une photo justificative. Réservée à l'organisateur. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasRole('admin'))) return new Response('Non autorisé', { status: 401 });
  const { id } = await params;
  const img = /^[A-Za-z0-9_-]{8,64}$/.test(id) ? await getStore().getProof(id) : null;
  if (!img) return new Response('Introuvable', { status: 404 });
  return new Response(img.bytes as BodyInit, { headers: { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
}
