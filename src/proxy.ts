import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, SESSION_RENEW_AFTER, sessionCookieOptions, signSession, verifySession } from '@/lib/session'

/**
 * Keeps the login cookie fresh and sends signed-out visitors to /login.
 *
 * API routes and Server Actions are not redirected: they check the session
 * themselves and answer with 401 / "log in again", so a save that fails because
 * the session expired keeps what was typed instead of receiving a login page.
 */
export async function proxy(request: NextRequest) {
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value)
  const signedIn = session !== null
  const { pathname, search } = request.nextUrl

  const response = NextResponse.next({ request })
  if (pathname === '/login') {
    if (signedIn) return redirect(request, '/')
  } else {
    const isApi = pathname.startsWith('/api/')
    const isAction = request.method !== 'GET' && request.method !== 'HEAD'
    if (!signedIn && !isApi && !isAction) {
      const next = pathname === '/' ? '' : pathname + search
      return redirect(request, next ? `/login?next=${encodeURIComponent(next)}` : '/login')
    }
  }

  // A session lasts 30 days from the last visit: renew the cookie once a day.
  if (session && Date.now() / 1000 - session.iat > SESSION_RENEW_AFTER) {
    response.cookies.set(SESSION_COOKIE, await signSession(session.sub), sessionCookieOptions)
  }
  return response
}

function redirect(request: NextRequest, to: string) {
  return NextResponse.redirect(new URL(to, request.url))
}

export const config = {
  matcher: [
    // Everything except static files, image optimisation, the PWA manifest and the cron endpoint.
    '/((?!_next/static|_next/image|api/cron|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)',
  ],
}
