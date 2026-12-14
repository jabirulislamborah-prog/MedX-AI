'use client'
import { Lock as IconLock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isNativePlatform } from '@/lib/native/platform'
import { appLockAvailable, unlockWithBiometrics } from '@/lib/native/biometrics'

const LOCK_KEY = 'meddrill:app-lock'
const UNLOCKED_KEY = 'meddrill:unlocked'

export default function AppLock() {
  const [locked, setLocked] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    if (!isNativePlatform()) return
    if (window.localStorage.getItem(LOCK_KEY) !== '1') return
    if (window.sessionStorage.getItem(UNLOCKED_KEY) === '1') return
    appLockAvailable().then(available => {
      if (!cancelled && available) setLocked(true)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!isNativePlatform()) return
    let listener
    import('@capacitor/app').then(({ App }) => {
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) return
        if (window.localStorage.getItem(LOCK_KEY) !== '1') return
        window.sessionStorage.removeItem(UNLOCKED_KEY)
        setLocked(true)
      }).then(handle => { listener = handle })
    }).catch(() => {})
    return () => { listener?.remove?.() }
  }, [])

  useEffect(() => {
    if (!locked) return
    let active = true
    setChecking(true)
    setMessage('')
    unlockWithBiometrics()
      .then(() => {
        if (!active) return
        window.sessionStorage.setItem(UNLOCKED_KEY, '1')
        setLocked(false)
      })
      .catch(error => {
        if (active) setMessage(error?.message || 'Biometric unlock was cancelled.')
      })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [locked, attempt])

  if (!locked) return null

  async function signOut() {
    try {
      const { createClient } = await import('@/lib/supabase/client')
      const supabase = createClient()
      await supabase.auth.signOut()
    } catch {}
    window.sessionStorage.clear()
    window.location.href = '/login'
  }

  return (
    <div className="app-lock" role="dialog" aria-modal="true" aria-label="MedDrill is locked">
      <div className="app-lock-card">
        <div style={{ fontSize: '3rem', marginBottom: 12 }} aria-hidden="true"><IconLock size="1em" aria-hidden="true" /></div>
        <h2 style={{ fontSize: '1.25rem', marginBottom: 8 }}>MedDrill is locked</h2>
        <p style={{ color: '#A29BCC', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 20 }}>
          Unlock with Face ID, fingerprint, or your device passcode to continue studying.
        </p>
        {message && <p role="alert" style={{ color: '#FCA5A5', fontSize: '0.85rem', marginBottom: 16 }}>{message}</p>}
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%', marginBottom: 10 }}
          onClick={() => setAttempt(value => value + 1)}
          disabled={checking}
        >
          {checking ? 'Unlocking…' : 'Unlock'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%' }} onClick={signOut}>
          Sign out
        </button>
      </div>
    </div>
  )
}
