import 'server-only';
import { randomInt } from 'node:crypto';
import { hashCode, sealSecret } from '@/core/session';
import type { Referee } from '@/core/types';

/** Un code à six chiffres qu'aucun autre arbitre n'a. Seules son empreinte et sa copie chiffrée sont gardées. */
export function freshCode(others: Pick<Referee, 'codeHash'>[]): { code: string; codeHash: string; codeSeal: string } {
  const used = new Set(others.map((r) => r.codeHash));
  for (;;) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const codeHash = hashCode(code);
    // La copie chiffrée permet à la page Jour J de remontrer le code ; l'empreinte reste seule juge à la connexion.
    if (!used.has(codeHash)) return { code, codeHash, codeSeal: sealSecret(code) };
  }
}
