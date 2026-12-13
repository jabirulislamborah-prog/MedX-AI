'use client'
import { appOrigin, isNativePlatform } from './platform'

export async function shareContent({ title, text, url }) {
  const target = url || appOrigin()
  try {
    if (isNativePlatform()) {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title, text, url: target, dialogTitle: 'Share with classmates' })
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title, text, url: target })
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText([text, target].filter(Boolean).join(' — '))
      return true
    }
  } catch {}
  return false
}
