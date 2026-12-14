'use client'
// One entry point for buzz feedback: Capacitor haptics in the native app,
// navigator.vibrate in browsers that have it (iOS Safari does not). Always an
// extra on top of visible feedback, never the only signal.
import { isNativePlatform } from './platform'

const IMPACTS = { light: 'Light', medium: 'Medium', heavy: 'Heavy' }
const NOTIFICATIONS = { success: 'Success', warning: 'Warning', error: 'Error' }
const PATTERNS = { tap: 10, success: 35, error: [30, 60, 30], warning: [30, 60, 30], streak: [20, 40, 20, 40, 60], submit: 80 }
export const VIBRATION_KEY = 'meddrill:vibration'

export function vibrationEnabled() {
  try {
    return window.localStorage.getItem(VIBRATION_KEY) !== '0'
  } catch {
    return false
  }
}

export function vibrate(kind = 'tap') {
  if (typeof window === 'undefined' || !vibrationEnabled()) return
  if (isNativePlatform()) return
  try {
    window.navigator.vibrate?.(PATTERNS[kind] ?? PATTERNS.tap)
  } catch {}
}

export async function hapticImpact(style = 'light') {
  if (!vibrationEnabled()) return
  if (!isNativePlatform()) return vibrate('tap')
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
    await Haptics.impact({ style: ImpactStyle[IMPACTS[style] || 'Light'] })
  } catch {}
}

export async function hapticNotify(type = 'success') {
  if (!vibrationEnabled()) return
  if (!isNativePlatform()) return vibrate(type)
  try {
    const { Haptics, NotificationType } = await import('@capacitor/haptics')
    await Haptics.notification({ type: NotificationType[NOTIFICATIONS[type] || 'Success'] })
  } catch {}
}
