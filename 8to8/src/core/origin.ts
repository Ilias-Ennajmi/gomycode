/** Adresse complète d'une page du site, telle que la voit le public. `null` si l'hôte reçu n'est pas un nom valable. */
export function publicUrl(headers: Headers, path: string): string | null {
  const host = (headers.get('x-forwarded-host') ?? headers.get('host') ?? '').split(',')[0].trim();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return null;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
  const proto = (headers.get('x-forwarded-proto') ?? (local ? 'http' : 'https')).split(',')[0].trim() === 'http' ? 'http' : 'https';
  return `${proto}://${host}${path}`;
}
