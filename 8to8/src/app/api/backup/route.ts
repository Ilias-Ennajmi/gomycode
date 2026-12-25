import { backupKeyOk, buildBackup } from '@/core/backup';
import { getStore } from '@/core/store';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };

/** Copie de secours pour le Google Sheet. Lecture seule : ne publie rien, ne modifie rien. */
export async function GET(req: Request) {
  const ok = backupKeyOk(req.headers.get('x-backup-key'), process.env.BACKUP_KEY);
  if (ok === 'unset') return Response.json({ error: 'Sauvegarde non configurée' }, { status: 503, headers });
  if (ok === 'bad') return Response.json({ error: 'Clé invalide' }, { status: 401, headers });
  const data = await getStore().load();
  return Response.json(buildBackup(data, Date.now(), new URL(req.url).origin), { headers });
}
