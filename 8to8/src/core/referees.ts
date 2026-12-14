import type { Id, Referee } from './types';

/** Les tapis d'un arbitre : le sien d'abord, puis ceux qu'il couvre en secours. */
export function refereeTeamIds(r: Pick<Referee, 'teamId' | 'extraTeamIds'>): Id[] {
  return [r.teamId, ...(r.extraTeamIds ?? []).filter((t) => t !== r.teamId)];
}

/** L'arbitre peut-il saisir pour ce tapis ? */
export function covers(r: Pick<Referee, 'teamId' | 'extraTeamIds'>, teamId: Id | undefined): boolean {
  return teamId !== undefined && (r.teamId === teamId || (r.extraTeamIds ?? []).includes(teamId));
}
