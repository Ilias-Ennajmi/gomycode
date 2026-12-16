import { fr } from './fr';
import { parseKm } from './km';
import { wallToEpoch } from './time';
import type { Id, Runner, Settings, Team } from './types';

type Err = { error: string };
const E = fr.admin;
const text = (v: unknown, max: number): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.length >= 1 && s.length <= max ? s : null;
};
const optional = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v: unknown, min: number, max: number): number | null => {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
};

export type TeamInput = { id: Id; name: unknown; color: unknown; treadmill: unknown; captain: unknown; logoId: Id | null; sort: number };

export function validateTeam(i: TeamInput): Team | Err {
  const name = text(i.name, 40);
  if (!name) return { error: E.errName };
  const color = typeof i.color === 'string' ? i.color.trim().toLowerCase() : '';
  if (!/^#[0-9a-f]{6}$/.test(color)) return { error: E.errColor };
  const treadmill = int(i.treadmill, 1, 99);
  if (treadmill === null) return { error: E.errTreadmill };
  return { id: i.id, name, color, treadmill, captain: optional(i.captain, 60), logoId: i.logoId, sort: i.sort, archived: false };
}

export type RunnerInput = { id: Id; teamId: Id; firstName: unknown; lastName: unknown; bib: unknown; phone: unknown; size: unknown; photoId: Id | null; sort: number };

/** `all` : tous les coureurs de l'événement, pour la taille de l'équipe et l'unicité du dossard. */
export function validateRunner(i: RunnerInput, all: Runner[], settings: Settings): Runner | Err {
  const firstName = text(i.firstName, 30);
  const lastName = text(i.lastName, 30);
  if (!firstName || !lastName) return { error: E.errRunnerName };
  const others = all.filter((r) => r.id !== i.id && !r.archived);
  if (others.filter((r) => r.teamId === i.teamId).length >= settings.maxTeamSize) return { error: E.errTeamFull(settings.maxTeamSize) };
  const bib = optional(i.bib, 4);
  if (bib && others.some((r) => r.bib === bib)) return { error: E.errBib(bib) };
  return { id: i.id, teamId: i.teamId, firstName, lastName, bib, photoId: i.photoId, phone: optional(i.phone, 20), size: optional(i.size, 5), sort: i.sort, archived: false };
}

export type SettingsForm = Record<
  'name' | 'date' | 'start' | 'end' | 'minTeamSize' | 'maxTeamSize' | 'maxSpeedKmh' | 'maxJumpKm' | 'milestoneKm' | 'minRunMin' | 'warnBeforeMin' | 'notRunAfterMin' | 'minStintMin' | 'roundMin' | 'autoPublishMin' | 'proof',
  unknown
>;

export function validateSettings(f: SettingsForm): Partial<Settings> | Err {
  const name = text(f.name, 40);
  if (!name) return { error: E.errName };
  const startAt = wallToEpoch(String(f.date ?? ''), String(f.start ?? ''));
  const endAt = wallToEpoch(String(f.date ?? ''), String(f.end ?? ''));
  if (startAt === null || endAt === null || endAt <= startAt) return { error: E.errTimes };
  const minTeamSize = int(f.minTeamSize, 1, 30);
  const maxTeamSize = int(f.maxTeamSize, 1, 30);
  const maxSpeedKmh = int(f.maxSpeedKmh, 5, 60);
  const minRunMin = int(f.minRunMin, 0, 720);
  const warnBeforeMin = int(f.warnBeforeMin, 0, 720);
  const roundMin = int(f.roundMin, 1, 60);
  const autoPublishMin = int(f.autoPublishMin, 0, 30);
  if (roundMin !== null && autoPublishMin !== null && autoPublishMin >= roundMin) return { error: E.errAuto };
  const proof = f.proof === 'off' || f.proof === 'asked' || f.proof === 'required' ? f.proof : null;
  const notRunAfterMin = int(f.notRunAfterMin, 0, 720);
  const minStintMin = 0; // règle des 5 minutes retirée
  const km = (v: unknown) => parseKm(typeof v === 'string' ? v : String(v ?? ''));
  const maxJumpDam = km(f.maxJumpKm);
  const milestoneDam = km(f.milestoneKm);
  if ([minTeamSize, maxTeamSize, maxSpeedKmh, minRunMin, warnBeforeMin, notRunAfterMin, minStintMin, maxJumpDam, milestoneDam, roundMin, autoPublishMin, proof].some((v) => v === null) || maxJumpDam === 0) {
    return { error: E.errNumber };
  }
  if ((minTeamSize as number) > (maxTeamSize as number)) return { error: E.errSizes };
  return {
    name, startAt, endAt,
    minTeamSize: minTeamSize as number, maxTeamSize: maxTeamSize as number, maxSpeedKmh: maxSpeedKmh as number,
    maxJumpDam: maxJumpDam as number, milestoneDam: milestoneDam as number,
    balance: { minRunMin: minRunMin as number, warnBeforeMin: warnBeforeMin as number, notRunAfterMin: notRunAfterMin as number, minStintMin: minStintMin as number },
    roundMin: roundMin as number, autoPublishMin: autoPublishMin as number, proof: proof as Settings['proof'],
  };
}
