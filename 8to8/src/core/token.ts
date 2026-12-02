import { createHmac, timingSafeEqual } from 'node:crypto';

export type Role = 'admin' | 'referee';

/** Les deux sessions couvrent la veille au soir, les douze heures de course et la remise des prix. */
export const SESSION_TTL_S: Record<Role, number> = { admin: 36 * 3600, referee: 36 * 3600 };

const mac = (role: Role, exp: number | string, secret: string) =>
  createHmac('sha256', secret).update(`${role}.${exp}`).digest('base64url');

/** Jeton de session : date d'expiration (secondes) + signature liée au rôle. */
export function signToken(role: Role, expSec: number, secret: string): string {
  return `${expSec}.${mac(role, expSec, secret)}`;
}

export function verifyToken(raw: string | undefined, role: Role, secret: string, nowSec: number): boolean {
  if (!raw) return false;
  const [exp, given] = raw.split('.');
  if (!exp || !given || !/^\d+$/.test(exp)) return false;
  const expected = Buffer.from(mac(role, exp, secret));
  const got = Buffer.from(given);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return false;
  return Number(exp) > nowSec;
}
