import 'server-only'
import { cookies } from 'next/headers'
import { connection } from 'next/server'
import pg from 'pg'
import { SESSION_COOKIE, verifySession } from '@/lib/session'

// Dates stay "YYYY-MM-DD" strings, timestamps ISO strings and counts numbers, as the app expects.
pg.types.setTypeParser(1082, (value) => value)
pg.types.setTypeParser(1184, (value) => new Date(value).toISOString())
pg.types.setTypeParser(20, (value) => Number(value))

/** A database error, with the short code a function raised (message) and its detail. */
export class DbError extends Error {
  details: string | null
  code: string | undefined
  constructor(message: string, details: string | null, code: string | undefined) {
    super(message)
    this.name = 'DbError'
    this.details = details
    this.code = code
  }
}

const globalPool = globalThis as unknown as { umiyaPool?: pg.Pool }

function pool(): pg.Pool {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL must be set (see .env.example).')
  if (!globalPool.umiyaPool) {
    globalPool.umiyaPool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 20_000, keepAlive: true })
    // An idle connection that Neon closed must not crash the server.
    globalPool.umiyaPool.on('error', (error) => console.error('Idle database connection failed:', error.message))
  }
  return globalPool.umiyaPool
}

function toDbError(error: unknown): DbError {
  const e = error as { message?: string; detail?: string; code?: string }
  return new DbError(e.message ?? String(error), e.detail ?? null, e.code)
}

export type Row = Record<string, unknown>
/**
 * The error of a connection that was already closed when it was used (Neon puts an idle database to
 * sleep, and a frozen server instance wakes up holding the old connection). The statement never ran.
 */
function isStaleConnection(error: unknown): boolean {
  const e = error as { message?: string; code?: string }
  return e?.code === 'ECONNRESET' || e?.code === 'EPIPE' || /Connection terminated unexpectedly/.test(e?.message ?? '')
}

/** Runs a statement on the pool, once more on a fresh connection when the first was already closed. */
async function run(sql: string, params: unknown[]) {
  try {
    return await pool().query(sql, params)
  } catch (error) {
    if (!isStaleConnection(error)) throw error
    return await pool().query(sql, params)
  }
}

type Outcome<T> = { data: T; error: null } | { data: null; error: DbError }

export type DB = {
  /** The signed-in shop member, or null. Without one, every query is refused. */
  userId: string | null
  /** Runs SQL ($1, $2 … for values) and returns the rows. Throws a DbError. */
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>
  /** Like query, but returns the error instead of throwing it (for errors the app answers itself). */
  attempt<T = Row>(sql: string, params?: unknown[]): Promise<Outcome<T[]>>
  /**
   * Calls a database function by name with named arguments. data is the function's result:
   * the rows of a table function, the value of one that returns a single value, or null for void.
   */
  rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<Outcome<T>>
}

type FnInfo = { retset: boolean; rettype: string; argnames: string[]; argtypes: string[] }
const functions = new Map<string, Promise<FnInfo>>()

function describeFunction(fn: string): Promise<FnInfo> {
  let info = functions.get(fn)
  if (!info) {
    info = pool()
      .query<{ retset: boolean; rettype: string; argnames: string[] | null; argtypes: string[] }>(
        `select p.proretset as retset, p.prorettype::regtype::text as rettype, p.proargnames as argnames,
                array(select t::regtype::text from unnest(p.proargtypes::oid[]) as t) as argtypes
           from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
        [fn],
      )
      .then(({ rows }) => {
        if (rows.length !== 1) throw new Error(`Database function ${fn} not found`)
        return { ...rows[0], argnames: rows[0].argnames ?? [] }
      })
    // A failed lookup must be tried again next time.
    info.catch(() => functions.delete(fn))
    functions.set(fn, info)
  }
  return info
}

function makeDb(userId: string | null, trusted: boolean): DB {
  const allowed = () => {
    if (!userId && !trusted) throw new Error('Not signed in')
  }

  const query = async <T = Row>(sql: string, params: unknown[] = []): Promise<T[]> => {
    allowed()
    try {
      return (await run(sql, params)).rows as T[]
    } catch (error) {
      throw toDbError(error)
    }
  }

  const attempt = async <T = Row>(sql: string, params: unknown[] = []): Promise<Outcome<T[]>> => {
    try {
      return { data: await query<T>(sql, params), error: null }
    } catch (error) {
      return { data: null, error: toDbError(error) }
    }
  }

  const rpc = async <T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<Outcome<T>> => {
    try {
      allowed()
      if (!/^[a-z_][a-z0-9_]*$/.test(fn)) throw new Error(`Bad function name ${fn}`)
      const info = await describeFunction(fn)

      const names = Object.keys(args).filter((name) => args[name] !== undefined)
      const values = names.map((name) => {
        const value = args[name]
        const type = info.argtypes[info.argnames.indexOf(name)]
        // pg turns a JS array into a Postgres array; JSON arguments must go as JSON text.
        return (type === 'jsonb' || type === 'json') && value !== null ? JSON.stringify(value) : value
      })
      const result = await run(
        `select * from public.${fn}(${names.map((name, i) => `${name} => $${i + 1}`).join(', ')})`,
        values,
      )

      if (info.rettype === 'void') return { data: null as T, error: null }
      const single = result.fields.length === 1 && result.fields[0].name === fn
      if (!single) return { data: result.rows as T, error: null }
      return { data: (info.retset ? result.rows.map((row) => row[fn]) : (result.rows[0]?.[fn] ?? null)) as T, error: null }
    } catch (error) {
      return { data: null, error: toDbError(error) }
    }
  }

  return { userId, query, attempt, rpc }
}

/**
 * The database for the person using the app, for Server Components, Server Actions and Route
 * Handlers. It reads the login cookie: without a valid session of a shop member, every query is
 * refused, so a page that forgets to check still cannot show shop data.
 * With Cache Components, call it only inside a <Suspense> boundary (it reads cookies).
 */
export async function getDb(): Promise<DB> {
  // Shop data is read when the page is opened, never while Next prefetches a link.
  await connection()
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value)
  if (!session) return makeDb(null, false)

  // Access can be withdrawn in SQL (delete the shop_members row), whatever cookie is out there.
  const { rows } = await run('select 1 from public.shop_members where user_id = $1 and role = $2', [session.sub, 'owner'])
  return makeDb(rows.length > 0 ? session.sub : null, false)
}

/** The signed-in user's id (the session cookie is verified), or null. */
export async function getUserId(db: DB): Promise<string | null> {
  return db.userId
}

/**
 * The database without a signed-in user: login, the weekly backup, maintenance scripts.
 * Server only; `server-only` makes importing it from a Client Component a build error.
 */
export function createServiceDb(): DB {
  return makeDb(null, true)
}
