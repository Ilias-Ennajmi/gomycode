import { publicState } from '@/core/api';
import { getStore } from '@/core/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get('v');
  const v = raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
  const body = await publicState(getStore(), v, Date.now());
  return Response.json(body, { headers: { 'Cache-Control': 'public, s-maxage=1, stale-while-revalidate=5' } });
}
