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
    pathname === '/panel' || pathname.startsWith('/panel/') || pathname === '/account';
  const isGuestOnly = pathname === '/login' || pathname === '/register';

  if (isProtected && !hasSessionCookie) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  if (isGuestOnly && hasSessionCookie) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/panel/:path*', '/account', '/login', '/register'],
};
