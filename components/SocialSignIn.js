'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { isNativePlatform } from '@/lib/native/platform'

const PROVIDERS = { google: 'Google', apple: 'Apple', azure: 'Microsoft', facebook: 'Facebook' }

// Shows a button only for providers switched on in Supabase, so turning one on
// needs no deploy and none can appear broken. Hidden in the native apps, where
// Google refuses sign-in from an embedded web view.
export default function SocialSignIn() {
  const [enabled, setEnabled] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (isNativePlatform()) return
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
    })
      .then((response) => response.json())
      .then((settings) => setEnabled(Object.keys(PROVIDERS).filter((id) => settings?.external?.[id])))
      .catch(() => {})
  }, [])

  async function signIn(provider) {
    setError('')
    const next = new URLSearchParams(window.location.search).get('next') || '/dashboard'
    const { error: oauthError } = await createClient().auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        ...(provider === 'azure' ? { scopes: 'email' } : {}),
      },
    })
    if (oauthError) setError(`Couldn't open ${PROVIDERS[provider]}. Try again, or use your email.`)
  }

  if (!enabled.length) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
      {enabled.map((id) => (
        <button key={id} type="button" className="btn btn-ghost" onClick={() => signIn(id)} style={{ width: '100%' }}>
          Continue with {PROVIDERS[id]}
        </button>
      ))}
      {error && <p role="alert" style={{ color: '#EF4444', fontSize: '0.85rem', margin: 0 }}>{error}</p>}
      <p style={{ color: '#94A3B8', fontSize: '0.8rem', textAlign: 'center', margin: '4px 0 0' }}>or use your email</p>
    </div>
  )
}
