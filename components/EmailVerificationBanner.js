'use client'
import { Mail as IconMail } from 'lucide-react'

import { useEffect, useState } from 'react'

const DISMISS_KEY = 'meddrill:email-verification-dismissed'

export default function EmailVerificationBanner({ email, style = {} }) {
  const [hidden, setHidden] = useState(false)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')
  const [tone, setTone] = useState('idle')

  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(DISMISS_KEY) === '1')
    } catch {
      setHidden(false)
    }
  }, [])

  if (!email || hidden) return null

  async function sendLink() {
    setSending(true)
    setMessage('')
    setTone('idle')
    try {
      const response = await fetch('/api/auth/verify-email', { method: 'POST' })
      const data = await response.json().catch(() => ({}))
      if (response.ok && data.ok) {
        setTone('ok')
        setMessage(data.alreadyVerified ? 'This email is already verified.' : `Link sent to ${email}. Check your inbox and spam folder.`)
        return
      }
      setTone('error')
      setMessage(data.error || 'We could not send the link. Please try again later.')
    } catch {
      setTone('error')
      setMessage("Can't connect. Check your internet and try again.")
    } finally {
      setSending(false)
    }
  }

  function dismiss() {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1')
    } catch {}
    setHidden(true)
  }

  return (
    <div
      className="card"
      style={{
        marginBottom: 24,
        padding: '16px 20px',
        border: '1px solid rgba(253,203,110,0.4)',
        background: 'rgba(253,203,110,0.08)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 12,
        ...style,
      }}
    >
      <span aria-hidden="true" style={{ fontSize: '1.1rem' }}><IconMail size="1em" aria-hidden="true" /></span>
      <div style={{ flex: '1 1 240px', minWidth: 0 }}>
        <strong style={{ display: 'block', fontSize: '0.9rem', marginBottom: 2 }}>
          Confirm your email
        </strong>
        <span style={{ color: '#A29BCC', fontSize: '0.8rem', lineHeight: 1.5 }}>
          Verify {email} so you can recover your account if you forget your password.
        </span>
        {tone === 'ok' && (
          <span style={{ display: 'block', color: '#00D2A0', fontSize: '0.78rem', marginTop: 4 }}>
            {message}
          </span>
        )}
        {tone === 'error' && (
          <span style={{ display: 'block', color: '#FF6B6B', fontSize: '0.78rem', marginTop: 4 }}>
            {message}
          </span>
        )}      </div>
      <button
        type="button"
        onClick={sendLink}
        disabled={sending || tone === 'ok'}
        className="btn btn-secondary btn-sm"
        style={{ opacity: sending || tone === 'ok' ? 0.6 : 1, cursor: sending || tone === 'ok' ? 'not-allowed' : 'pointer' }}
      >
        {sending ? 'Sending…' : tone === 'ok' ? 'Sent' : 'Send link'}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss email verification reminder"
        style={{ background: 'none', border: 'none', color: '#A29BCC', cursor: 'pointer', fontSize: '1.1rem', lineHeight: 1, padding: 4 }}
      >
        ×
      </button>
    </div>
  )
}
