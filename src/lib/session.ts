/**
 * The login session: a cookie holding { sub (user id), iat, exp } signed with AUTH_SECRET (HMAC-SHA256).
 * Web Crypto only, so it runs in the proxy and in server code alike.
 */
export const SESSION_COOKIE = 'umiya_session'
/** A session lasts 30 days from the last visit (the proxy renews it once a day). */
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30
/** Renew when the cookie is older than this. */
export const SESSION_RENEW_AFTER = 60 * 60 * 24

export type Session = { sub: string; iat: number }

const encoder = new TextEncoder()

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
    return Uint8Array.from(binary, (char) => char.charCodeAt(0))
  } catch {
    return null
  }
}

async function signingKey(usage: 'sign' | 'verify'): Promise<CryptoKey> {
  const secret = process.env.AUTH_SECRET
  if (!secret || secret.length < 32) throw new Error('AUTH_SECRET must be set to at least 32 characters (see .env.example).')
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage])
}

/** A cookie value for this user, issued now. */
export async function signSession(userId: string, nowMs = Date.now()): Promise<string> {
  const iat = Math.floor(nowMs / 1000)
  const payload = toBase64Url(encoder.encode(JSON.stringify({ sub: userId, iat, exp: iat + SESSION_MAX_AGE })))
  const signature = await crypto.subtle.sign('HMAC', await signingKey('sign'), encoder.encode(payload))
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`
}

/** The session in a cookie value, or null when it is missing, altered or expired. */
export async function verifySession(token: string | undefined, nowMs = Date.now()): Promise<Session | null> {
  if (!token) return null
  const [payload, signature, extra] = token.split('.')
  if (!payload || !signature || extra !== undefined) return null

  const signatureBytes = fromBase64Url(signature)
  if (!signatureBytes) return null
  const genuine = await crypto.subtle.verify('HMAC', await signingKey('verify'), signatureBytes, encoder.encode(payload))
  if (!genuine) return null

  const bytes = fromBase64Url(payload)
  if (!bytes) return null
  try {
    const { sub, iat, exp } = JSON.parse(new TextDecoder().decode(bytes)) as Partial<Record<'sub' | 'iat' | 'exp', unknown>>
    if (typeof sub !== 'string' || typeof iat !== 'number' || typeof exp !== 'number') return null
    if (exp * 1000 <= nowMs) return null
    return { sub, iat }
  } catch {
    return null
  }
}

/** Cookie settings shared by login, renewal and logout. */
export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: SESSION_MAX_AGE,
} as const
