import { postActions, refereeView } from '@/core/api';
import { currentActor } from '@/core/session';
import { getStore } from '@/core/store';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

/** Tout ce dont l'arbitre a besoin pour calculer la course sur sa tablette. */
export async function GET() {
  try {
    const actor = await currentActor();
    if (actor === null) return Response.json({ error: 'auth' }, { status: 401, headers: noStore });
    return Response.json({ ...refereeView(await getStore().load(), actor), serverNow: Date.now() }, { headers: noStore });
  } catch (e) {
    // Base momentanément injoignable : le téléphone garde sa copie et réessaie.
    console.error('referee GET', e);
    return Response.json({ error: 'unavailable' }, { status: 503, headers: noStore });
  }
}

export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  try {
    const res = await postActions(getStore(), await currentActor({ allowInactive: true }), body, Date.now());
    return Response.json(res.body, { status: res.status, headers: noStore });
  } catch (e) {
    // Rien n'est perdu : les saisies restent dans la file du téléphone, qui les renverra.
    console.error('referee POST', e);
    return Response.json({ error: 'unavailable' }, { status: 503, headers: noStore });
  }
}
