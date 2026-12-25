import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/** Transmet l'adresse demandée aux pages organisateur : après la connexion, on rouvre la page voulue (télécommande, régie…). */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-e8-path', request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/admin/:path*', '/dashboard/:path*'] };
