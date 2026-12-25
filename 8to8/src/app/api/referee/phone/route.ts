import { runnerPhoneFor } from '@/core/phone';
import { currentActor } from '@/core/session';
import { getStore } from '@/core/store';

export const dynamic = 'force-dynamic';

/**
 * Le téléphone d'un coureur, demandé au moment d'appeler : il n'est jamais gardé dans la tablette de l'arbitre,
 * et un arbitre n'obtient que ceux de son tapis.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('runner') ?? '';
  const res = runnerPhoneFor(await getStore().load(), await currentActor(), id);
  return Response.json(res.phone ? { phone: res.phone } : { error: res.status }, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
}
