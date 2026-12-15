import type { RaceData } from './types';

export type HubCheckKey = 'rehearsal' | 'times' | 'teams' | 'treadmills' | 'referees' | 'codes' | 'calls' | 'password';
export type HubCheck = { key: HubCheckKey; ok: boolean };

/** Ce qu'il faut vérifier le matin du jour J. Chaque point se lit dans les données, rien à cocher à la main. */
export function hubChecks(data: RaceData, opts: { now: number; adminSaved: boolean }): HubCheck[] {
  const s = data.settings;
  const teams = data.teams.filter((t) => !t.archived);
  const active = data.referees.filter((r) => r.active);
  const size = (id: string) => data.runners.filter((r) => r.teamId === id && !r.archived).length;
  return [
    { key: 'rehearsal', ok: !s.rehearsal },
    { key: 'times', ok: s.endAt > opts.now },
    { key: 'teams', ok: teams.length > 0 && teams.every((t) => size(t.id) >= s.minTeamSize && size(t.id) <= s.maxTeamSize) },
    // Deux équipes sur le même tapis : les arbitres et l'écran les confondraient.
    { key: 'treadmills', ok: new Set(teams.map((t) => t.treadmill)).size === teams.length },
    { key: 'referees', ok: teams.length > 0 && teams.every((t) => active.some((r) => r.teamId === t.id)) },
    { key: 'codes', ok: active.every((r) => !!r.codeSeal) },
    // Les appels synchronisés réglés : sans intervalle, aucun téléphone ne sonne pour les relevés.
    { key: 'calls', ok: s.roundMin > 0 },
    { key: 'password', ok: opts.adminSaved },
  ];
}

/** Le message prêt à envoyer à un arbitre : le lien remplit son code tout seul. */
export function refereeMessage(p: { name: string; treadmill: number; team: string; code: string; link: string }): string {
  return [
    `Bonjour ${p.name}, voici ton accès arbitre 8 to 8.`,
    `Tapis ${p.treadmill} · ${p.team}`,
    `Ouvre ce lien : ${p.link}`,
    `Ton code : ${p.code.slice(0, 3)} ${p.code.slice(3)}`,
  ].join('\n');
}

export const whatsappShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
