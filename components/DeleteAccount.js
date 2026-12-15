'use client'
import { Trash2 as IconTrash2, TriangleAlert as IconTriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function DeleteAccount() {
  const [open, setOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function removeAccount() {
    if (confirmation !== 'DELETE') {
      setError('Type DELETE to confirm.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/account/delete', { method: 'POST' })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Could not delete your account.')
      const supabase = createClient()
      try { await supabase.auth.signOut() } catch {}
      window.location.href = '/login?deleted=1'
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete your account.')
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '16px 0',
          border: 0, borderBottom: '1px solid #334155', background: 'transparent', cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span aria-hidden="true" style={{ fontSize: '1.2rem', width: 24, textAlign: 'center' }}><IconTrash2 size="1em" aria-hidden="true" /></span>
        <span style={{ flex: 1, color: '#EF4444', fontSize: '0.95rem' }}>Delete account</span>
        <span style={{ color: '#64748B' }}>›</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          style={{
            position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.75)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 'calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom))',
          }}
          onClick={() => !loading && setOpen(false)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 420, background: '#1E293B', padding: 28 }}
            onClick={event => event.stopPropagation()}
          >
            <div style={{ fontSize: '2.2rem', marginBottom: 12 }} aria-hidden="true"><IconTriangleAlert size="1em" aria-hidden="true" /></div>
            <h2 id="delete-account-title" style={{ fontSize: '1.25rem', marginBottom: 10 }}>Delete your account?</h2>
            <p style={{ color: '#94A3B8', fontSize: '0.88rem', lineHeight: 1.65, marginBottom: 18 }}>
              This permanently removes your profile, uploads, lessons, flashcards, question history, battle records, and study progress. It cannot be undone.
            </p>

            <label htmlFor="delete-confirmation" style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: 8, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              Type DELETE to confirm
            </label>
            <input
              id="delete-confirmation"
              className="input"
              value={confirmation}
              onChange={event => setConfirmation(event.target.value)}
              autoComplete="off"
              disabled={loading}
              style={{ marginBottom: 14 }}
            />

            {error && <p role="alert" style={{ color: '#FCA5A5', fontSize: '0.84rem', marginBottom: 14 }}>{error}</p>}

            <div style={{ display: 'flex', gap: 10, flexDirection: 'column' }}>
              <button
                type="button"
                className="btn btn-danger"
                onClick={removeAccount}
                disabled={loading || confirmation !== 'DELETE'}
                style={{ width: '100%' }}
              >
                {loading ? 'Deleting…' : 'Delete permanently'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} disabled={loading}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
