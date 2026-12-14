'use client'
import { LoaderCircle as IconLoaderCircle, MailCheck as IconMailCheck, Stethoscope as IconStethoscope } from 'lucide-react'
import { useState, Suspense } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordForm />
    </Suspense>
  )
}

function ForgotPasswordForm() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const supabase = createClient()
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      email.toLowerCase().trim(),
      {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      }
    )

    if (resetError) {
      const message = String(resetError.message || '')
      if (/rate limit|too many/i.test(message)) {
        setError('Too many reset emails right now. Please wait about an hour and try again.')
      } else {
        setError(message || 'Unable to send the reset email. Please try again.')
      }
    } else {
      setSent(true)
    }
    setLoading(false)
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
        background: 'radial-gradient(ellipse at 20% 50%, rgba(30,64,175,0.25) 0%, transparent 60%), radial-gradient(ellipse at 80% 20%, rgba(13,148,136,0.15) 0%, transparent 50%)'
      }} />

      <div style={{ width: '100%', maxWidth: 400, position: 'relative', zIndex: 1 }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
            <div style={{
              width: 56, height: 56,
              background: 'linear-gradient(135deg, #1E40AF, #0D9488)',
              borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.6rem',
              boxShadow: '0 8px 32px rgba(30,64,175,0.3)'
            }}>
              <IconStethoscope size="1em" aria-hidden="true" />
            </div>
          </Link>
        </div>

        <div style={{
          background: '#1E293B',
          borderRadius: 24,
          padding: 32,
          border: '1px solid #334155'
        }}>
          {sent ? (
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '3rem', marginBottom: 16 }}><IconMailCheck size="1em" aria-hidden="true" /></div>
              <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#F8FAFC', marginBottom: 8 }}>
                Check your inbox
              </h1>
              <p style={{ color: '#94A3B8', fontSize: '0.9rem', marginBottom: 24, lineHeight: 1.6 }}>
                We sent a password reset link to <strong style={{ color: '#F8FAFC' }}>{email}</strong>.<br />
                It expires in 1 hour.
              </p>
              <Link href="/login" style={{
                display: 'block', padding: '14px', borderRadius: 14, textAlign: 'center',
                background: '#3B82F6', color: 'white', fontWeight: 600, textDecoration: 'none',
                fontSize: '0.95rem'
              }}>
                ← Back to Sign In
              </Link>
            </div>
          ) : (
            <>
              <h1 style={{ fontSize: '1.6rem', fontWeight: 700, color: '#F8FAFC', marginBottom: 4, textAlign: 'center' }}>
                Reset password
              </h1>
              <p style={{ color: '#94A3B8', fontSize: '0.9rem', textAlign: 'center', marginBottom: 28 }}>
                Enter your email and we&apos;ll send a reset link
              </p>

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#94A3B8', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Email
                  </label>
                  <input
                    type="email"
                    placeholder="you@medschool.edu"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    style={{
                      width: '100%', padding: '14px 16px',
                      background: '#0F172A', border: '1px solid #334155',
                      borderRadius: 12, color: '#F8FAFC', fontSize: '0.95rem',
                      outline: 'none', transition: 'all 0.2s', boxSizing: 'border-box'
                    }}
                    onFocus={e => e.target.style.borderColor = '#3B82F6'}
                    onBlur={e => e.target.style.borderColor = '#334155'}
                  />
                </div>

                {error && (
                  <div style={{
                    background: 'rgba(239,68,68,0.1)',
                    border: '1px solid rgba(239,68,68,0.3)',
                    borderRadius: 12, padding: '14px 16px',
                    color: '#EF4444', fontSize: '0.88rem'
                  }}>
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%', padding: '16px', borderRadius: 14, border: 'none',
                    background: loading ? '#64748B' : '#3B82F6',
                    color: 'white', fontSize: '1rem', fontWeight: 600,
                    cursor: loading ? 'not-allowed' : 'pointer',
                    transition: 'all 0.2s',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                  }}
                >
                  {loading ? (
                    <>
                      <span style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}><IconLoaderCircle size="1em" aria-hidden="true" /></span>
                      Sending...
                    </>
                  ) : (
                    'Send Reset Link'
                  )}
                </button>
              </form>

              <p style={{ textAlign: 'center', color: '#94A3B8', fontSize: '0.9rem', marginTop: 24 }}>
                Remember it?{' '}
                <Link href="/login" style={{ color: '#3B82F6', fontWeight: 600 }}>
                  Sign in →
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
