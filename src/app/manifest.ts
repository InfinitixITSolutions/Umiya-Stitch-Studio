import type { MetadataRoute } from 'next'

/** Lets the shop add the app to the phone's home screen; it then opens full screen, like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Umiya Cutpiece',
    short_name: 'Umiya',
    description: 'Orders and measurements for Umiya Cutpiece, Rajkot',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#C62828',
    icons: [
      // The shop's logo, as uploaded in Settings (the red U until then).
      { src: '/logo.png', sizes: '192x192', purpose: 'any' },
      { src: '/logo.png', sizes: '512x512', purpose: 'any' },
    ],
  }
}
