import { requireRole } from '@/core/session';
import { ranking } from '@/core/stats';
import { rankingImage } from '../../og';
import { loadPublished } from '../../results';

export const dynamic = 'force-dynamic';

/** Le classement publié, en image à poster. */
export async function GET() {
  await requireRole('admin');
  const { data, race, date } = await loadPublished();
  const img = await rankingImage({
    name: data.settings.name, date, final: race.status === 'finished' && race.locked,
    rows: ranking(race, data.teams), teamById: new Map(data.teams.map((t) => [t.id, t])),
  });
  img.headers.set('Content-Disposition', 'inline; filename="8to8-classement.png"');
  return img;
}
