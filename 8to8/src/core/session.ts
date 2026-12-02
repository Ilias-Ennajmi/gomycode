import 'server-only';
import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { signToken, verifyToken, type Role } from './token';

const COOKIE: Record<Role, string> = { admin: 'e8_admin', referee: 'e8_ref' };
/** L'arbitre reste connecté toute la course, même après une nuit de préparation. */
const TTL_S: Record<Role, number> = { admin: 12 * 3600, referee: 36 * 3600 };
const LOGIN: Record<Role, string> = { admin: '/admin/login', referee: '/arbitre/login' };

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.E8TO8_STORE === 'memory' && (process.env.NODE_ENV !== 'production' || process.env.E8TO8_LOCAL_BUILD === '1')) return 'dev-only-secret-dev-only-secret-dev-only';
  throw new Error("Variable d'environnement manquante : SESSION_SECRET");
}

const secure = process.env.NODE_ENV === 'production';

export async function openSession(role: Role): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + TTL_S[role];
  (await cookies()).set(COOKIE[role], signToken(role, exp, secret()), {
    httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: TTL_S[role],
  });
}

export async function closeSession(role: Role): Promise<void> {
  (await cookies()).delete({ name: COOKIE[role], path: '/' });
}

/** Rôle le plus élevé de la session, ou `null`. L'administrateur peut tout ce que peut l'arbitre. */
export async function currentRole(): Promise<Role | null> {
  const jar = await cookies();
  const now = Date.now() / 1000;
  if (verifyToken(jar.get(COOKIE.admin)?.value, 'admin', secret(), now)) return 'admin';
  if (verifyToken(jar.get(COOKIE.referee)?.value, 'referee', secret(), now)) return 'referee';
  return null;
}

export async function hasRole(role: Role): Promise<boolean> {
  const r = await currentRole();
  return r === 'admin' || (r !== null && r === role);
}

export async function requireRole(role: Role): Promise<void> {
  if (!(await hasRole(role))) redirect(LOGIN[role]);
}

export async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'inconnue';
  return createHash('sha256').update(`${ip}|${secret()}`).digest('hex').slice(0, 32);
}
