'use client'
import { useEffect, useState } from 'react'
import { isNativePlatform } from '@/lib/native/platform'
import { appLockAvailable } from '@/lib/native/biometrics'
import { setDailyReminder } from '@/lib/native/reminders'

export default function MobileSettings() {
  const [visible, setVisible] = useState(false)
  const [biometry, setBiometry] = useState(false)
  const [appLock, setAppLock] = useState(false)
  const [reminder, setReminder] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    Promise.resolve().then(async () => {
      if (!isNativePlatform()) return
      setVisible(true)
      setAppLock(window.localStorage.getItem('meddrill:app-lock') === '1')
      setReminder(window.localStorage.getItem('meddrill:daily-reminder') === '1')
      setBiometry(await appLockAvailable())
    })
  }, [])

  function toggleLock() {
    const next = !appLock
    if (next && !biometry) {
      setMessage('Set up Face ID, a fingerprint, or a device passcode first.')
      return
    }
    window.localStorage.setItem('meddrill:app-lock', next ? '1' : '0')
    window.sessionStorage.setItem('meddrill:unlocked', '1')
    setAppLock(next)
    setMessage(next ? 'App lock enabled. It applies the next time you open MedDrill.' : 'App lock disabled.')
  }

  async function toggleReminder() {
    const next = !reminder
    const result = await setDailyReminder(next, 20)
    if (!result.ok) {
      setMessage(result.reason === 'permission'
        ? 'Notifications are blocked. Enable them in your device settings.'
        : 'Reminders are unavailable on this device.')
      return
    }
    window.localStorage.setItem('meddrill:daily-reminder', next ? '1' : '0')
    setReminder(next)
    setMessage(next ? 'Daily reminder set for 8:00 PM.' : 'Daily reminder turned off.')
  }

  if (!visible) return null

  return (
    <section className="card mobile-settings" aria-labelledby="mobile-settings-title">
      <h3 id="mobile-settings-title" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#94A3B8', marginBottom: 16, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        📱 Mobile settings
      </h3>

      <div className="settings-row">
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>App lock</div>
          <div style={{ color: '#64748B', fontSize: '0.78rem', marginTop: 2 }}>
            {biometry ? 'Use Face ID, a fingerprint, or your device passcode when reopening.' : 'No biometrics or passcode available.'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={appLock}
          aria-label="App lock"
          className={`toggle${appLock ? ' on' : ''}`}
          onClick={toggleLock}
        >
          <span /></button>
      </div>

      <div className="settings-row" style={{ borderBottom: 'none' }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>Daily study reminder</div>
          <div style={{ color: '#64748B', fontSize: '0.78rem', marginTop: 2 }}>A local notification at 8:00 PM, no account required.</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={reminder}
          aria-label="Daily study reminder"
          className={`toggle${reminder ? ' on' : ''}`}
          onClick={toggleReminder}
        >
          <span /></button>
      </div>

      {message && <p role="status" style={{ color: '#93C5FD', fontSize: '0.8rem', marginTop: 12 }}>{message}</p>}
    </section>
  )
}
