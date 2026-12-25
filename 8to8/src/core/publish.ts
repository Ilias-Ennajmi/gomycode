import type { Action, Id } from './types';

type Publish = Action & { kind: 'publish' };

/** L'équipe qu'une action concerne. `null` : toute la course (départ, pause générale, verrou, publication). */
export function teamOfAction(a: Action, byId: Map<Id, Action>): Id | null {
  switch (a.kind) {
    case 'reading':
    case 'switch':
    case 'adjust':
      return a.teamId;
    case 'pause':
    case 'resume':
      return a.teamId ?? null;
    case 'edit':
    case 'void': {
      const t = byId.get(a.target);
      return t && t.kind !== 'edit' && t.kind !== 'void' ? teamOfAction(t, byId) : null;
    }
    default:
      return null;
  }
}

const isPublish = (a: Action): a is Publish => a.kind === 'publish';

/** Par équipe, le numéro d'ordre jusqu'où ses chiffres sont publics. `before` : sans les publications à partir de ce numéro. */
export function publishCuts(actions: Action[], before = Infinity): Record<Id, number> {
  const cuts: Record<Id, number> = {};
  for (const a of actions) {
    if (!isPublish(a) || a.seq >= before) continue;
    // Une publication ne peut jamais couvrir ce qui est arrivé après elle.
    for (const [teamId, seq] of Object.entries(a.upTo)) cuts[teamId] = Math.max(cuts[teamId] ?? 0, Math.min(seq, a.seq));
  }
  return cuts;
}

/** Ce qui reste en attente de publication, pour une action d'équipe. */
function gated(a: Action): boolean {
  return a.kind === 'reading' || a.kind === 'adjust' || a.kind === 'edit' || a.kind === 'void';
}

/**
 * Le journal tel que le public a le droit de le voir. Départ, pauses et verrou sont toujours là :
 * ils se voient en direct et ne révèlent aucune distance.
 */
export function publishedActions(actions: Action[], cuts: Record<Id, number> = publishCuts(actions)): Action[] {
  const byId = new Map(actions.map((a) => [a.id, a]));
  return actions.filter((a) => {
    // Qui tient quel tapis ne regarde que l'organisation.
    if (a.kind === 'duty') return false;
    if (!gated(a)) return true;
    const teamId = teamOfAction(a, byId);
    return teamId !== null && a.seq <= (cuts[teamId] ?? 0);
  });
}

/** Par équipe, les actions saisies mais pas encore publiques, dans l'ordre d'arrivée. */
export function pendingActions(actions: Action[]): Record<Id, Action[]> {
  const cuts = publishCuts(actions);
  const byId = new Map(actions.map((a) => [a.id, a]));
  const out: Record<Id, Action[]> = {};
  for (const a of [...actions].sort((x, y) => x.seq - y.seq)) {
    if (!gated(a)) continue;
    const teamId = teamOfAction(a, byId);
    if (teamId !== null && a.seq > (cuts[teamId] ?? 0)) (out[teamId] ??= []).push(a);
  }
  return out;
}

export function lastPublish(actions: Action[]): Publish | null {
  let last: Publish | null = null;
  for (const a of actions) if (isPublish(a) && (!last || a.seq > last.seq)) last = a;
  return last;
}

/** Par équipe, l'heure de sa dernière publication. */
export function publishTimes(actions: Action[]): Record<Id, number> {
  const out: Record<Id, number> = {};
  for (const a of actions) {
    if (!isPublish(a)) continue;
    for (const teamId of Object.keys(a.upTo)) out[teamId] = Math.max(out[teamId] ?? 0, a.at);
  }
  return out;
}
