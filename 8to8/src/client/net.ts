/** Délai au-delà duquel une requête est abandonnée : le téléphone passe « hors ligne » et réessaie, au lieu de rester figé. */
export const FETCH_TIMEOUT_MS = 8000;

/** `fetch` qui abandonne au bout de `ms` millisecondes (rejette alors, comme une coupure réseau). */
export function fetchT(input: RequestInfo | URL, init: RequestInit = {}, ms = FETCH_TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  // Une annulation demandée par l'appelant garde son effet.
  init.signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer));
}
