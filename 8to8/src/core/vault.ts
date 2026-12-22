import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Copies chiffrées (AES-256-GCM) des codes d'arbitres et du mot de passe, pour que la page Jour J puisse
 * les remontrer à l'organisateur. La clé vient d'un secret du serveur : sans lui, la base ne révèle rien.
 */
const key = (secret: string) => createHash('sha256').update(`e8to8-vault|${secret}`).digest();

export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(secret), iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), body].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

/** Le texte d'origine, ou `null` si la copie manque, est abîmée, ou a été faite avec une autre clé. */
export function openSeal(sealed: string | null | undefined, secret: string): string | null {
  const parts = (sealed ?? '').split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const [iv, tag, body] = parts.slice(1).map((p) => Buffer.from(p, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', key(secret), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
