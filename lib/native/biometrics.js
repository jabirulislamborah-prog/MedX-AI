'use client'
import { isNativePlatform } from './platform'

export async function biometricsAvailable() {
  if (!isNativePlatform()) return false
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    const result = await BiometricAuth.checkBiometry()
    return Boolean(result.isAvailable)
  } catch {
    return false
  }
}

// The app lock accepts biometrics or the device passcode/PIN as its fallback.
// `deviceIsSecure` stays true on a PIN-only device where `isAvailable` is false.
export async function appLockAvailable() {
  if (!isNativePlatform()) return false
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    const result = await BiometricAuth.checkBiometry()
    return Boolean(result.isAvailable || result.deviceIsSecure)
  } catch {
    return false
  }
}

export async function unlockWithBiometrics() {
  const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
  await BiometricAuth.authenticate({
    reason: 'Unlock MedDrill',
    cancelTitle: 'Cancel',
    allowDeviceCredentials: true,
  })
  return true
}
