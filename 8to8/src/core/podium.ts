/** Cérémonie de fin sur l'écran : le podium, l'équipe gagnante, le classement général, puis les trois en boucle. */
export type PodiumPhase = 'podium' | 'winner' | 'ranking';

/** Un palier du podium toutes les quatre secondes : troisième, deuxième, vainqueur. */
export const STEP_MS = 4000;
/** Le podium complet reste dix-huit secondes après le vainqueur. */
export const PODIUM_MS = 3 * STEP_MS + 18_000;
/** L'équipe gagnante, seule à l'écran. */
export const WINNER_MS = 20_000;

/** Le classement général, avant de reprendre au podium. */
export const RANKING_MS = 25_000;
export const LOOP_MS = PODIUM_MS + WINNER_MS + RANKING_MS;

export function podiumPhase(at: number | null, now: number): PodiumPhase | null {
  if (at === null) return null;
  const e = now - at < 0 ? now - at : (now - at) % LOOP_MS;
  return e < PODIUM_MS ? 'podium' : e < PODIUM_MS + WINNER_MS ? 'winner' : 'ranking';
}

/** Nombre de paliers révélés : 0 avant le premier, 3 quand le vainqueur est monté. */
export function podiumStep(at: number, now: number): number {
  // À partir du deuxième passage, le podium revient complet, sans refaire la révélation.
  if (now - at >= LOOP_MS) return 3;
  return Math.max(0, Math.min(3, Math.floor((now - at) / STEP_MS) + 1));
}

/** Valeur de `podiumAt` qui met l'écran sur le visuel demandé à l'instant `now`. */
export function podiumAtFor(phase: PodiumPhase, now: number): number {
  return phase === 'podium' ? now + 1500 : phase === 'winner' ? now - PODIUM_MS : now - PODIUM_MS - WINNER_MS;
}
