import type { MetadataRoute } from 'next'

/** Lets the shop add the app to the phone's home screen; it then opens full screen, like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Umiya Stitch Studio',
    short_name: 'Umiya',
    description: 'Orders and measurements for Umiya Stitch Studio, Rajkot',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#C62828',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
