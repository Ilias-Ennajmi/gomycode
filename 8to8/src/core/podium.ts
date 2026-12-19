/** Cérémonie de fin sur l'écran : le podium, puis l'équipe gagnante, puis le classement général qui reste. */
export type PodiumPhase = 'podium' | 'winner' | 'ranking';

/** Un palier du podium toutes les quatre secondes : troisième, deuxième, vainqueur. */
export const STEP_MS = 4000;
/** Le podium complet reste dix-huit secondes après le vainqueur. */
export const PODIUM_MS = 3 * STEP_MS + 18_000;
/** L'équipe gagnante, seule à l'écran. */
export const WINNER_MS = 20_000;

export function podiumPhase(at: number | null, now: number): PodiumPhase | null {
  if (at === null) return null;
  const e = now - at;
  return e < PODIUM_MS ? 'podium' : e < PODIUM_MS + WINNER_MS ? 'winner' : 'ranking';
}

/** Nombre de paliers révélés : 0 avant le premier, 3 quand le vainqueur est monté. */
export function podiumStep(at: number, now: number): number {
  return Math.max(0, Math.min(3, Math.floor((now - at) / STEP_MS) + 1));
}

/** Valeur de `podiumAt` qui met l'écran sur le visuel demandé à l'instant `now`. */
export function podiumAtFor(phase: PodiumPhase, now: number): number {
  return phase === 'podium' ? now + 1500 : phase === 'winner' ? now - PODIUM_MS : now - PODIUM_MS - WINNER_MS;
}
