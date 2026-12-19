import type { Id, Referee } from './types';

type Ref = Pick<Referee, 'id' | 'teamId' | 'extraTeamIds' | 'active' | 'sort'> & { reserve?: boolean | null };
type DutyLike = { kind: string; teamId?: Id; holderId?: Id; voided?: boolean };

/** Les tapis d'un arbitre : le sien d'abord, puis ceux qu'il couvre en secours. */
export function refereeTeamIds(r: Pick<Referee, 'teamId' | 'extraTeamIds'>): Id[] {
  return [r.teamId, ...(r.extraTeamIds ?? []).filter((t) => t !== r.teamId)];
}

/** L'arbitre peut-il saisir pour ce tapis ? */
export function covers(r: Pick<Referee, 'teamId' | 'extraTeamIds'>, teamId: Id | undefined): boolean {
  return teamId !== undefined && (r.teamId === teamId || (r.extraTeamIds ?? []).includes(teamId));
}

/**
 * L'arbitre au tapis : le dernier qui l'a pris (« Je prends le tapis »), s'il est toujours actif et sur ce tapis ;
 * sinon le titulaire (premier arbitre actif du tapis qui n'est pas remplaçant) ; sinon n'importe quel arbitre du tapis.
 */
export function onDuty(referees: readonly Ref[], actions: readonly DutyLike[], teamId: Id): Id | null {
  const ok = (id?: Id) => referees.some((r) => r.id === id && r.active && covers(r, teamId));
  for (let i = actions.length - 1; i >= 0; i--) {
    const a = actions[i];
    if (a.kind === 'duty' && a.teamId === teamId && !a.voided && ok(a.holderId)) return a.holderId as Id;
  }
  const live = referees.filter((r) => r.active && covers(r, teamId)).sort((a, b) => a.sort - b.sort);
  return (live.find((r) => r.teamId === teamId && !r.reserve) ?? live.find((r) => !r.reserve) ?? live[0])?.id ?? null;
}

/**
 * Échange de poste : chacun prend le tapis, le rôle (titulaire ou remplaçant) et les tapis de secours de l'autre.
 * Le nom et le code restent à la personne : son téléphone affiche son nouveau tapis sans se reconnecter.
 */
export function swapPosts(a: Referee, b: Referee, now: number): [Referee, Referee] {
  const take = (me: Referee, other: Referee): Referee => ({
    ...me, teamId: other.teamId, extraTeamIds: other.extraTeamIds ?? [], reserve: !!other.reserve,
    ...(other.teamId !== me.teamId ? { prevTeamId: me.teamId, movedAt: now } : {}),
  });
  return [take(a, b), take(b, a)];
}
