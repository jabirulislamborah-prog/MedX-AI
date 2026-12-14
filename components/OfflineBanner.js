'use client'
import { TriangleAlert as IconTriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isNativePlatform } from '@/lib/native/platform'

export default function OfflineBanner() {
  const [online, setOnline] = useState(true)

  useEffect(() => {
    let cancelled = false
    let removeNetworkListener = null

    const update = () => {
      if (!cancelled && typeof navigator !== 'undefined') setOnline(navigator.onLine)
    }

    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)

    if (isNativePlatform()) {
      import('@capacitor/network').then(async ({ Network }) => {
        const status = await Network.getStatus()
        if (!cancelled) setOnline(status.connected)
        const listener = await Network.addListener('networkStatusChange', next => {
          if (!cancelled) setOnline(next.connected)
        })
        removeNetworkListener = () => listener.remove()
      }).catch(() => {})
    }

    return () => {
      cancelled = true
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
      if (removeNetworkListener) removeNetworkListener()
    }
  }, [])

  if (online) return null

  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <span aria-hidden="true"><IconTriangleAlert size="1em" aria-hidden="true" /></span> You&apos;re offline. Some actions may not save.
    </div>
  )
}
