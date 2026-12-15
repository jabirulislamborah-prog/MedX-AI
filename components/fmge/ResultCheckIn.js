'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

// Asks how the last FMGE went. One tap is enough; the score is optional.
export default function ResultCheckIn({ label }) {
  const router = useRouter()
  const [outcome, setOutcome] = useState(null)
  const [score, setScore] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/fmge/outcome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome, score: score === '' ? null : Number(score) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "We couldn't save that.")
      router.refresh()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  const choice = (value, text) => (
    <button type="button" onClick={() => setOutcome(value)} className={`btn btn-sm ${outcome === value ? 'btn-primary' : 'btn-ghost'}`}>{text}</button>
  )

  return (
    <div className="card" style={{ marginBottom: 24, padding: '20px 24px', border: '1px solid rgba(108,92,231,0.35)' }}>
      <h2 style={{ fontSize: '1.1rem', margin: '0 0 6px', fontFamily: "'Space Grotesk',sans-serif" }}>How did {label} go?</h2>
      <p style={{ color: '#94A3B8', fontSize: '0.9rem', margin: '0 0 14px' }}>
        Tell us your result and MedDrill builds your next step around it. If you didn&apos;t clear it, you get a retake plan sized to your real score.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {choice('passed', 'I passed')}
        {choice('not_passed', "I didn't clear it")}
        {choice('did_not_sit', "I didn't sit it")}
      </div>
      {outcome && outcome !== 'did_not_sit' && (
        <label style={{ display: 'block', color: '#CBD5E1', fontSize: '0.9rem', marginBottom: 12 }}>
          Your score out of 300 (optional)
          <input type="number" inputMode="numeric" min={0} max={300} value={score} onChange={(e) => setScore(e.target.value)}
            style={{ display: 'block', marginTop: 6, width: 140, padding: '8px 10px', borderRadius: 8, border: '1px solid #334155', background: '#0F172A', color: '#F8FAFC' }} />
        </label>
      )}
      {error && <p style={{ color: '#F87171', fontSize: '0.85rem', margin: '0 0 10px' }}>{error}</p>}
      <button type="button" className="btn btn-primary" disabled={!outcome || busy} onClick={save}>{busy ? 'Saving…' : 'Save my result'}</button>
      <p style={{ color: '#64748B', fontSize: '0.75rem', margin: '10px 0 0' }}>Only you and MedDrill see this. We use results to check our pass estimates against real outcomes.</p>
    </div>
  )
}
