import 'server-only'
import type { DB } from '@/server/db'

export type Tailor = { id: string; name: string }

/** The shop's tailors, A to Z, for Settings and for the tailor chips on an order. */
export async function listTailors(db: DB): Promise<Tailor[]> {
  return db.query<Tailor>('select id, name from public.tailors order by lower(name), created_at')
}
