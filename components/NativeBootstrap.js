'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { isNativePlatform } from '@/lib/native/platform'

const TAB_ROOTS = new Set([
  '/dashboard', '/learn', '/qbank', '/flashcards', '/tutor', '/battle',
  '/squads', '/leaderboard', '/curated', '/upload', '/profile', '/pricing',
])

function pathFromDeepLink(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    const combined = `/${parsed.host}${parsed.pathname}`.replace(/\/+$/, '')
    return combined.startsWith('/') && !combined.startsWith('//') ? combined : ''
  } catch {
    return ''
  }
}

export default function NativeBootstrap() {
  const router = useRouter()

  useEffect(() => {
    if (!isNativePlatform()) return

    let cancelled = false
    const disposers = []

    ;(async () => {
      try {
        const [{ StatusBar, Style }, { SplashScreen }, { App }] = await Promise.all([
          import('@capacitor/status-bar'),
          import('@capacitor/splash-screen'),
          import('@capacitor/app'),
        ])
        if (cancelled) return

        await StatusBar.setStyle({ style: Style.Light }).catch(() => {})
        await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {})
        await SplashScreen.hide().catch(() => {})

        const backListener = await App.addListener('backButton', ({ canGoBack }) => {
          if (canGoBack) {
            window.history.back()
            return
          }
          if (!TAB_ROOTS.has(window.location.pathname)) {
            router.push('/dashboard')
            return
          }
          App.minimizeApp().catch(() => App.exitApp())
        })

        const linkListener = await App.addListener('appUrlOpen', ({ url }) => {
          const path = pathFromDeepLink(url)
          if (path) router.push(path)
        })

        disposers.push(backListener, linkListener)
      } catch {}
    })()

    return () => {
      cancelled = true
      disposers.forEach(listener => listener?.remove?.())
    }
  }, [router])

  return null
}
