'use client'
import { isNativePlatform } from './platform'

const IMPACTS = { light: 'Light', medium: 'Medium', heavy: 'Heavy' }
const NOTIFICATIONS = { success: 'Success', warning: 'Warning', error: 'Error' }

export async function hapticImpact(style = 'light') {
  if (!isNativePlatform()) return
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
    await Haptics.impact({ style: ImpactStyle[IMPACTS[style] || 'Light'] })
  } catch {}
}

export async function hapticNotify(type = 'success') {
  if (!isNativePlatform()) return
  try {
    const { Haptics, NotificationType } = await import('@capacitor/haptics')
    await Haptics.notification({ type: NotificationType[NOTIFICATIONS[type] || 'Success'] })
  } catch {}
}
