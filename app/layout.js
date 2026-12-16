import StreakToast from '@/components/StreakToast'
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
  title: 'MedDrill: FMGE practice, free beta',
  description: 'FMGE previous-year questions, timed mocks, flashcards and study tools built from your own notes.',
  keywords: 'FMGE, FMGE previous year questions, FMGE mock test, NEET-PG, flashcards, medical quiz',
  applicationName: 'MedDrill',
  openGraph: {
    title: 'MedDrill: FMGE practice, free beta',
    description: 'Timed FMGE mocks, a pass-line estimate against the 150/300 mark, and study tools built from your own notes.',
    siteName: 'MedDrill',
    type: 'website',
    images: [{ url: '/icons/icon-512.png', width: 512, height: 512 }],
  },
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
        <StreakToast />
        <NativeBootstrap />
        <AppLock />
      </body>
    </html>
  )
}
