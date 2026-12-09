import type { Action, ActionPayload, Runner, Settings, Team } from '@/core/types';

export const T0 = Date.UTC(2026, 11, 19, 7, 0, 0); // 08:00 à Casablanca (UTC+1)
export const MIN = 60_000;
export const HOUR = 3_600_000;

export const settings: Settings = {
  name: '8 to 8',
  startAt: T0,
  endAt: T0 + 12 * HOUR,
  minTeamSize: 6,
  maxTeamSize: 8,
  maxSpeedKmh: 25,
  maxJumpDam: 1500,
  milestoneDam: 2500,
  balance: { minRunMin: 60, warnBeforeMin: 120, notRunAfterMin: 240, minStintMin: 5 },
  roundMin: 15,
  autoPublishMin: 5,
  proof: 'asked',
  brand: { asicsId: null, planetId: null },
  rehearsal: false,
  screen: { widgets: [], forced: null, banner: null, podiumAt: null },
};

export const team = (id: string, sort = 0): Team => ({
  id, name: `Équipe ${id}`, color: '#ff0000', logoId: null, treadmill: sort + 1, captain: '', sort, archived: false,
});

export const runner = (id: string, teamId: string, sort = 0): Runner => ({
  id, teamId, firstName: id, lastName: 'Test', bib: id, photoId: null, phone: '0600000000', size: 'M', sort, archived: false,
});

/** Fabrique d'actions : identifiants et numéros d'ordre attribués dans l'ordre d'appel. */
export function maker() {
  let n = 0;
  return (p: ActionPayload, at: number, device = 't1', refereeId: string | null = null): Action => {
    n += 1;
    return { ...p, id: `a${n}`, at, device, seq: n, receivedAt: at, actor: 'referee', refereeId } as Action;
  };
}

export const reading = (teamId: string, runnerId: string, dam: number, extra: { reset?: boolean; damBeforeReset?: number } = {}) =>
  ({ kind: 'reading', teamId, runnerId, dam, ...extra }) as const;
