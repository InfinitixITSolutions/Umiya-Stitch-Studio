import { createHash } from 'node:crypto'
import { connection } from 'next/server'
import { createServiceDb } from '@/server/db'

const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/

/**
 * The shop's logo as a picture: the one saved in Settings, or the original red "U" until there is one.
 * It is public on purpose (the login page, the browser tab and the phone's home screen all use it),
 * and it is the same picture that is printed at the top of the slip.
 */
export async function GET(request: Request) {
  // Read when asked, never at build time.
  await connection()

  const [row] = await createServiceDb()
    .query<{ logo: string | null }>('select logo from public.shop_settings where id = 1')
    .catch(() => [undefined])
  const match = row?.logo ? DATA_URL.exec(row.logo) : null
  if (!row?.logo || !match) {
    // Not cached: a logo uploaded a moment later, or a database that was still waking up, must not be remembered as "no logo".
    return new Response(null, { status: 307, headers: { Location: '/icons/icon-512.png', 'Cache-Control': 'no-store' } })
  }

  // A new logo shows within a minute or so (the CDN keeps the last one that long).
  const etag = `"${createHash('sha1').update(row.logo).digest('hex').slice(0, 20)}"`
  const headers = {
    'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600',
    ETag: etag,
  }
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })
  return new Response(Buffer.from(match[2], 'base64'), { headers: { ...headers, 'Content-Type': match[1] } })
}
