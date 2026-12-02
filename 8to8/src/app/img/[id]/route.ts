import { getStore } from '@/core/store';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const img = /^[0-9a-f-]{36}$/.test(id) ? await getStore().getImage(id) : null;
  if (!img) return new Response('Introuvable', { status: 404 });
  return new Response(img.bytes as BodyInit, {
    headers: { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}
