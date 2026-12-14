import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { FocusScroll } from '@/components/focus-scroll'
import './globals.css'

const geistSans = Geist({
  variable: '--font-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Umiya Cutpiece',
  description: 'Orders and measurements for Umiya Cutpiece, Rajkot',
  applicationName: 'Umiya Cutpiece',
  // The shop's own logo (or the red U until one is uploaded in Settings).
  icons: { icon: '/logo.png', shortcut: '/logo.png', apple: '/logo.png' },
  // iPhone "Add to Home Screen": full screen, named "Umiya" under the icon.
  appleWebApp: { capable: true, title: 'Umiya', statusBarStyle: 'default' },
  // Mobile numbers are shown everywhere; links to call are added on purpose, not by Safari.
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  themeColor: '#C62828',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <FocusScroll />
        {children}
      </body>
    </html>
  )
}
