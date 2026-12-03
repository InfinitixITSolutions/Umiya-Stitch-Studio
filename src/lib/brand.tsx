import { ImageResponse } from 'next/og'

export const BRAND_RED = '#C62828'

/** The app icon: a white "U" on Umiya red, drawn at any square size. */
export function brandIcon(size: number, rounded = false) {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: BRAND_RED,
          color: '#fff',
          fontSize: Math.round(size * 0.62),
          fontWeight: 700,
          borderRadius: rounded ? Math.round(size * 0.2) : 0,
        }}
      >
        U
      </div>
    ),
    { width: size, height: size },
  )
}
