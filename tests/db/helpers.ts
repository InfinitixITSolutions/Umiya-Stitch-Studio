import { randomUUID } from 'node:crypto'
import pg from 'pg'

// Return `date` columns as "YYYY-MM-DD" strings (as Supabase JS does), not JS Dates.
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Q = <R = any>(sql: string, params?: unknown[]) => Promise<R[]>

/**
 * Runs `fn` as a freshly created signed-in user (optionally a shop member),
 * inside one transaction that is ALWAYS rolled back.
 *
 * Each query runs in its own savepoint, so a query that is expected to fail
 * does not abort the queries after it.
 *
 * Note: sequences (nextval, setval) are not rolled back, so slip numbers and
 * customer numbers in the dev database keep moving forward. That is accepted.
 */
export async function withUser<T>(opts: { member: boolean }, fn: (q: Q) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL })
  await client.connect()
  try {
    await client.query('begin')
    const id = randomUUID()
    await client.query(
      `insert into auth.users (id, email, aud, role) values ($1, $2, 'authenticated', 'authenticated')`,
      [id, `t-${id}@example.test`],
    )
    if (opts.member) {
      await client.query(`insert into public.shop_members (user_id, role) values ($1, 'owner')`, [id])
    }
    await client.query('set local role authenticated')
    await client.query(
      `select set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )

    const q: Q = async (sql, params) => {
      await client.query('savepoint q')
      try {
        const res = await client.query(sql, params as unknown[] | undefined)
        await client.query('release savepoint q')
        return res.rows
      } catch (error) {
        await client.query('rollback to savepoint q')
        throw error
      }
    }

    return await fn(q)
  } finally {
    await client.query('rollback').catch(() => {})
    await client.end()
  }
}

/** Runs `fn` as the database owner (no Row Level Security), inside a transaction that is rolled back. */
export async function asOwner<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL })
  await client.connect()
  try {
    await client.query('begin')
    const q: Q = async (sql, params) => (await client.query(sql, params as unknown[] | undefined)).rows
    return await fn(q)
  } finally {
    await client.query('rollback').catch(() => {})
    await client.end()
  }
}
