import 'server-only';
import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getStore } from './store';
import { openSeal, seal } from './vault';
import { SESSION_TTL_S as TTL_S, readToken, signToken, verifyToken, type Role } from './token';
import type { Referee } from './types';

const COOKIE: Record<Role, string> = { admin: 'e8_admin', referee: 'e8_ref' };
const LOGIN: Record<Role, string> = { admin: '/admin/login', referee: '/arbitre/login' };

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.E8TO8_STORE === 'memory' && (process.env.NODE_ENV !== 'production' || process.env.E8TO8_LOCAL_BUILD === '1')) return 'dev-only-secret-dev-only-secret-dev-only';
  throw new Error("Variable d'environnement manquante : SESSION_SECRET");
}

const secure = process.env.NODE_ENV === 'production';

/** Qui agit : l'organisateur, ou un arbitre avec son tapis tel qu'il est en base à l'instant. */
export type Actor = { role: 'admin' } | { role: 'referee'; referee: Referee };

/** Empreinte d'un code d'arbitre. Le code lui-même n'est jamais stocké. */
export function hashCode(code: string): string {
  return createHash('sha256').update(`${code}|${secret()}`).digest('hex');
}

/** Copie chiffrée d'un code ou d'un mot de passe, que seul ce serveur sait rouvrir (page Jour J). */
export const sealSecret = (plain: string): string => seal(plain, secret());
export const openSecret = (sealed: string | null | undefined): string | null => openSeal(sealed, secret());

export async function openSession(role: Role, sub = ''): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + TTL_S[role];
  (await cookies()).set(COOKIE[role], signToken(role, exp, secret(), sub), {
    httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: TTL_S[role],
  });
}

export async function closeSession(role: Role): Promise<void> {
  (await cookies()).delete({ name: COOKIE[role], path: '/' });
}

/**
 * L'acteur de la session, ou `null`. L'arbitre est relu en base à chaque fois : désactivé, ou son code
 * régénéré depuis, sa session ne vaut plus rien. `allowInactive` : pour laisser un arbitre désactivé
 * rendre les saisies qu'il avait faites avant.
 */
export async function currentActor(opts: { allowInactive?: boolean } = {}): Promise<Actor | null> {
  const jar = await cookies();
  const now = Date.now() / 1000;
  if (verifyToken(jar.get(COOKIE.admin)?.value, 'admin', secret(), now)) return { role: 'admin' };
  const t = readToken(jar.get(COOKIE.referee)?.value, 'referee', secret(), now);
  if (!t) return null;
  const [id, gen] = t.sub.split(':');
  const referee = (await getStore().load()).referees.find((r) => r.id === id);
  if (!referee || String(referee.gen) !== gen) return null;
  if (!referee.active && !(opts.allowInactive && referee.deactivatedAt)) return null;
  return { role: 'referee', referee };
}

export async function currentRole(): Promise<Role | null> {
  return (await currentActor())?.role ?? null;
}

export async function hasRole(role: Role): Promise<boolean> {
  const r = await currentRole();
  return r === 'admin' || (r !== null && r === role);
}

/** Une adresse interne de l'espace organisateur, la seule forme acceptée pour revenir après la connexion. */
export function safeNext(next: unknown): string | null {
  return typeof next === 'string' && /^\/(admin|dashboard)(\/[a-z0-9-]+)*$/.test(next) && !next.startsWith('/admin/login') ? next : null;
}

/** `next` : la page à rouvrir une fois connecté (un lien ou un QR ouvert sur un téléphone pas encore connecté). */
export async function requireRole(role: Role, next?: string): Promise<void> {
  if (await hasRole(role)) return;
  const back = role === 'admin' ? safeNext(next ?? (await headers()).get('x-e8-path')) : null;
  redirect(back ? `${LOGIN[role]}?next=${encodeURIComponent(back)}` : LOGIN[role]);
}

export async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'inconnue';
  return createHash('sha256').update(`${ip}|${secret()}`).digest('hex').slice(0, 32);
}
