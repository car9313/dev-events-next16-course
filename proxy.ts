import { getSessionCookie } from 'better-auth/cookies';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Comprobación optimista de la cookie de sesión (Next 16 llama `proxy` a lo que
 * antes era `middleware`). La validez real la verifican cada página y cada
 * server action con `getCurrentUser()` / `requireRole()`.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSessionCookie = Boolean(getSessionCookie(request));

  const isProtected =
    pathname === '/panel' ||
    pathname.startsWith('/panel/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/account';

  if (isProtected && !hasSessionCookie) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  // `/login` y `/register` no se redirigen acá: una cookie huérfana o vencida
  // (p. ej. tras resetear la base de desarrollo) dejaría al usuario en un bucle
  // sin forma de llegar al formulario. Cada página valida la sesión real.
  return NextResponse.next();
}

export const config = {
  matcher: ['/panel/:path*', '/admin/:path*', '/account'],
};
