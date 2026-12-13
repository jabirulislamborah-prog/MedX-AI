import './globals.css'
import '@fontsource/inter/300.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/space-grotesk/300.css'
import '@fontsource/space-grotesk/400.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/space-grotesk/700.css'
import AnalyticsProvider from '@/components/AnalyticsProvider'
import PWARegister from '@/components/PWARegister'
import OfflineBanner from '@/components/OfflineBanner'
import NativeBootstrap from '@/components/NativeBootstrap'
import AppLock from '@/components/AppLock'

export const metadata = {
  title: 'MedDrill — The Duolingo for Medicine',
  description: 'Master medicine through AI-powered micro-learning, smart flashcards, QBank, and gamified battles. Built for USMLE, NEET-PG, and beyond.',
  keywords: 'medical education, USMLE, NEET-PG, flashcards, spaced repetition, medical quiz',
  applicationName: 'MedDrill',
  appleWebApp: {
    capable: true,
    title: 'MedDrill',
    statusBarStyle: 'black-translucent',
  },
  formatDetection: { telephone: false, email: false, address: false },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/icon-180.png', sizes: '180x180', type: 'image/png' }],
  },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0F172A',
  colorScheme: 'dark',
  interactiveWidget: 'resizes-content',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head />
      <body>
        <AnalyticsProvider>
          {children}
        </AnalyticsProvider>
        <PWARegister />
        <OfflineBanner />
        <NativeBootstrap />
        <AppLock />
      </body>
    </html>
  )
}
