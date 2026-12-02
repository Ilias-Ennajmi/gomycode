import { postActions } from '@/core/api';
import { currentRole } from '@/core/session';
import { getStore } from '@/core/store';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

/** Tout ce dont l'arbitre a besoin pour calculer la course sur sa tablette. */
export async function GET() {
  if ((await currentRole()) === null) return Response.json({ error: 'auth' }, { status: 401, headers: noStore });
  const data = await getStore().load();
  return Response.json({ ...data, serverNow: Date.now() }, { headers: noStore });
}

export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  const res = await postActions(getStore(), await currentRole(), body, Date.now());
  return Response.json(res.body, { status: res.status, headers: noStore });
}
