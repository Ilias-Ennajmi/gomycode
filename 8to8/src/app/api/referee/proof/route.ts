import { postProof } from '@/core/api';
import { currentActor } from '@/core/session';
import { getStore } from '@/core/store';

export const dynamic = 'force-dynamic';

/** Photo justificative d'un relevé, envoyée par le téléphone de l'arbitre après le relevé lui-même. */
export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  const res = await postProof(getStore(), await currentActor({ allowInactive: true }), body);
  return Response.json(res.body, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
}
