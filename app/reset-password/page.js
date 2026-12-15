'use client'
import { Hourglass as IconHourglass, Stethoscope as IconStethoscope } from 'lucide-react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false)
  const [hasSession, setHasSession] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const supabase = createClient()
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setHasSession(Boolean(data.session))
      setReady(true)
    })
    return () => { cancelled = true }
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    const supabase = createClient()
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setError(updateError.message || 'Could not update your password. Request a new reset link.')
      setLoading(false)
      return
    }

    window.location.href = '/dashboard'
  }

  return (
    <div className="auth-page" style={{
      minHeight: '100dvh',
      background: '#0F172A',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      position: 'relative',
      overflow: 'hidden',
    }}>
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        background: 'radial-gradient(ellipse at 20% 50%, rgba(30,64,175,0.25) 0%, transparent 60%), radial-gradient(ellipse at 80% 20%, rgba(13,148,136,0.15) 0%, transparent 50%)',
      }} />

      <div style={{ width: '100%', maxWidth: 400, position: 'relative', zIndex: 1 }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
            <div style={{
              width: 56, height: 56,
              background: 'linear-gradient(135deg, #1E40AF, #0D9488)',
              borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.6rem',
              boxShadow: '0 8px 32px rgba(30,64,175,0.3)',
            }}><IconStethoscope size="1em" aria-hidden="true" /></div>
          </Link>
        </div>

        <div style={{ background: '#1E293B', borderRadius: 24, padding: 32, border: '1px solid #334155' }}>
          {!ready ? (
            <p style={{ color: '#94A3B8', textAlign: 'center' }}>Checking your reset link…</p>
          ) : !hasSession ? (
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '3rem', marginBottom: 16 }}><IconHourglass size="1em" aria-hidden="true" /></div>
              <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#F8FAFC', marginBottom: 8 }}>This link has expired</h1>
              <p style={{ color: '#94A3B8', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 24 }}>
                Request a new password reset email and open the newest link on this device.
              </p>
              <Link href="/forgot-password" style={{
                display: 'block', padding: '14px', borderRadius: 14, textAlign: 'center',
                background: '#3B82F6', color: 'white', fontWeight: 600, textDecoration: 'none', fontSize: '0.95rem',
              }}>
                Request a new link
              </Link>
            </div>
          ) : (
            <>
              <h1 style={{ fontSize: '1.6rem', fontWeight: 700, color: '#F8FAFC', marginBottom: 4, textAlign: 'center' }}>
                Choose a new password
              </h1>
              <p style={{ color: '#94A3B8', fontSize: '0.9rem', textAlign: 'center', marginBottom: 28 }}>
                Use at least 8 characters.
              </p>

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div>
                  <label htmlFor="new-password" style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#94A3B8', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    New password
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    required
                    minLength={8}
                    style={{
                      width: '100%', padding: '14px 16px', boxSizing: 'border-box',
                      background: '#0F172A', border: '1px solid #334155',
                      borderRadius: 12, color: '#F8FAFC', fontSize: '1rem',
                      outline: 'none',
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="confirm-password" style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#94A3B8', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Confirm password
                  </label>
                  <input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={event => setConfirm(event.target.value)}
                    required
                    minLength={8}
                    style={{
                      width: '100%', padding: '14px 16px', boxSizing: 'border-box',
                      background: '#0F172A', border: '1px solid #334155',
                      borderRadius: 12, color: '#F8FAFC', fontSize: '1rem',
                      outline: 'none',
                    }}
                  />
                </div>

                {error && (
                  <div role="alert" style={{
                    background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
                    borderRadius: 12, padding: '14px 16px', color: '#EF4444', fontSize: '0.88rem',
                  }}>
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%', padding: '16px', borderRadius: 14, border: 'none',
                    background: loading ? '#64748B' : '#3B82F6', color: 'white',
                    fontSize: '1rem', fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
                  }}
                >
                  {loading ? 'Saving…' : 'Save new password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
