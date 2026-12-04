import 'server-only'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { connection } from 'next/server'
import { assertSupabaseEnv, supabaseAnonKey, supabaseUrl } from '@/lib/supabase-env'
import type { Database } from '@/types/database'

export type DB = SupabaseClient<Database>

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * It acts as the signed-in user (session cookie), so Row Level Security applies.
 * With Cache Components, call it only inside a <Suspense> boundary (it reads cookies).
 */
export async function createClient(): Promise<DB> {
  assertSupabaseEnv()
  // Shop data is read when the page is opened, never while Next prefetches a link:
  // it stays fresh, prefetching costs no database calls, and the client may read the
  // clock (session expiry), which a prefetch render does not allow.
  await connection()
  const cookieStore = await cookies()
  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options)
        } catch {
          // Server Components cannot set cookies; the proxy keeps the session fresh instead.
        }
      },
    },
  })
}

/** The signed-in user's id (the session token is verified), or null. */
export async function getUserId(db: DB): Promise<string | null> {
  const { data, error } = await db.auth.getClaims()
  if (error || !data?.claims?.sub) return null
  return data.claims.sub
}
