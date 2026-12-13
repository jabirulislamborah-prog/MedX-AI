'use client'
import { useEffect } from 'react'
import { isNativePlatform } from '@/lib/native/platform'

export default function PWARegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (isNativePlatform()) return
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

    const timer = setTimeout(() => {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }, 1200)

    return () => clearTimeout(timer)
  }, [])

  return null
}
