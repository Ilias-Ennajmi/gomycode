import { runnerResult } from '@/core/share';
import { runnerImage } from '../../../og';
import { RUNNER_ID, loadPublished } from '../../../results';

export const dynamic = 'force-dynamic';

/** L'image de résultat d'un coureur. Seulement après la course, et seulement les chiffres publiés. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!RUNNER_ID.test(id)) return new Response('Introuvable', { status: 404 });
  const { data, race, date } = await loadPublished();
  const r = race.status === 'finished' ? runnerResult(race, data.teams, data.runners, id) : null;
  if (!r) return new Response('Introuvable', { status: 404 });
  const img = await runnerImage(r, { name: data.settings.name, date });
  const slug = `${r.firstName}-${r.lastName}`.normalize('NFD').replace(/[^\w-]+/g, '').toLowerCase() || 'resultat';
  img.headers.set('Content-Disposition', `inline; filename="8to8-${slug}.png"`);
  return img;
}
