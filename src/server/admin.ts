import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { assertSupabaseEnv, supabaseUrl } from '@/lib/supabase-env'
import type { Database } from '@/types/database'

/**
 * Service-role client: bypasses Row Level Security. Server only (backups, maintenance).
 * Never import this from a Client Component; `server-only` makes that a build error.
 */
export function createAdminClient() {
  assertSupabaseEnv()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set')
  return createClient<Database>(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
