import { createHmac, timingSafeEqual } from 'node:crypto';

export type Role = 'admin' | 'referee';

/** Les deux sessions couvrent la veille au soir, les douze heures de course et la remise des prix. */
export const SESSION_TTL_S: Record<Role, number> = { admin: 36 * 3600, referee: 36 * 3600 };

const mac = (role: Role, exp: number | string, sub: string, secret: string) =>
  createHmac('sha256', secret).update(`${role}.${exp}.${sub}`).digest('base64url');

/**
 * Jeton de session : date d'expiration (secondes), sujet, signature liée au rôle.
 * Le sujet d'un arbitre est `identifiant:génération` ; celui de l'administrateur est vide.
 */
export function signToken(role: Role, expSec: number, secret: string, sub = ''): string {
  return `${expSec}.${sub}.${mac(role, expSec, sub, secret)}`;
}

export function readToken(raw: string | undefined, role: Role, secret: string, nowSec: number): { sub: string } | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [exp, sub, given] = parts;
  if (!exp || !given || !/^\d+$/.test(exp) || !/^[A-Za-z0-9_:-]{0,80}$/.test(sub)) return null;
  const expected = Buffer.from(mac(role, exp, sub, secret));
  const got = Buffer.from(given);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  return Number(exp) > nowSec ? { sub } : null;
}

export function verifyToken(raw: string | undefined, role: Role, secret: string, nowSec: number): boolean {
  return readToken(raw, role, secret, nowSec) !== null;
}
