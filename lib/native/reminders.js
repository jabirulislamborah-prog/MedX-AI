'use client'
import { isNativePlatform } from './platform'

export const REMINDER_ID = 4201

export async function setDailyReminder(enabled, hour = 20) {
  if (!isNativePlatform()) return { ok: false, reason: 'not-native' }
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    if (!enabled) {
      await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] })
      return { ok: true }
    }

    let permission = await LocalNotifications.checkPermissions()
    if (permission.display !== 'granted') {
      permission = await LocalNotifications.requestPermissions()
    }
    if (permission.display !== 'granted') return { ok: false, reason: 'permission' }

    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] })
    await LocalNotifications.schedule({
      notifications: [{
        id: REMINDER_ID,
        title: 'Keep your streak alive 🔥',
        body: 'A short MedDrill session keeps your streak going.',
        schedule: { on: { hour, minute: 0 }, repeats: true, allowWhileIdle: true },
      }],
    })
    return { ok: true }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}
