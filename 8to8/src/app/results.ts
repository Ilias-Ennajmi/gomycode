import 'server-only';
import { publishedActions, publishTimes } from '@/core/publish';
import { computeRace } from '@/core/race';
import { getStore } from '@/core/store';
import { formatLongDate } from '@/core/time';

/** La course telle que le public a le droit de la voir : seulement les chiffres publiés. */
export async function loadPublished() {
  const data = await getStore().load();
  const now = Date.now();
  const race = computeRace(data.settings, data.teams, publishedActions(data.actions), now, publishTimes(data.actions));
  return { data, race, now, date: formatLongDate(data.settings.startAt) };
}

/** Un identifiant de coureur plausible, avant d'aller chercher quoi que ce soit. */
export const RUNNER_ID = /^[A-Za-z0-9_-]{1,64}$/;
