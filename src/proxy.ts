import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAnonKey, supabaseUrl } from '@/lib/supabase-env'

/**
 * Keeps the Supabase session cookie fresh and sends signed-out visitors to /login.
 *
 * API routes and Server Actions are not redirected: they check the session
 * themselves and answer with 401 / "log in again", so a save that fails because
 * the session expired keeps what was typed instead of receiving a login page.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options)
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value)
      },
    },
  })

  // Nothing may run between creating the client and getClaims(): it refreshes an expired session.
  const { data } = await supabase.auth.getClaims()
  const signedIn = Boolean(data?.claims?.sub)
  const { pathname, search } = request.nextUrl

  if (pathname === '/login') {
    return signedIn ? redirectKeepingCookies(request, response, '/') : response
  }

  const isApi = pathname.startsWith('/api/')
  const isAction = request.method !== 'GET' && request.method !== 'HEAD'
  if (!signedIn && !isApi && !isAction) {
    const next = pathname === '/' ? '' : pathname + search
    return redirectKeepingCookies(request, response, next ? `/login?next=${encodeURIComponent(next)}` : '/login')
  }

  return response
}

function redirectKeepingCookies(request: NextRequest, from: NextResponse, to: string) {
  const redirect = NextResponse.redirect(new URL(to, request.url))
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie)
  return redirect
}

export const config = {
  matcher: [
    // Everything except static files, image optimisation, the PWA manifest and the cron endpoint.
    '/((?!_next/static|_next/image|api/cron|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)',
  ],
}
