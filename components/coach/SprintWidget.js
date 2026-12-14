'use client'
import { Zap as IconZap } from 'lucide-react'
import { useState } from 'react'
import Link from 'next/link'
import { formatClock, useSprintTimer } from '@/components/coach/useSprintTimer'
import { SPRINT_PRESETS } from '@/lib/coach/sprint'

// Dashboard sprint card: pick how long you have, get the one plan that fits.
// The plan itself is computed server-side (rule-based, no AI quota).
export default function SprintWidget() {
  const [plan, setPlan] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [minutes, setMinutes] = useState('')
  const timer = useSprintTimer()

  async function planSprint(value) {
    const requested = Number(value)
    if (!Number.isInteger(requested) || requested < 1 || requested > 120) {
      setError('Choose between 1 and 120 minutes.')
      return
    }
    setLoading(true)
    setError('')
    timer.stop()
    try {
      const response = await fetch('/api/coach/sprint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes: requested }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not plan that sprint.')
      setPlan(data.plan)
    } catch (e) {
      setError(e.message || 'Could not plan that sprint.')
    } finally {
      setLoading(false)
    }
  }

  const customIsValid = /^\d+$/.test(minutes) && Number(minutes) >= 1 && Number(minutes) <= 120

  return (
    <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: '1.3rem' }} aria-hidden="true"><IconZap size="1em" aria-hidden="true" /></span>
        <h3 style={{ margin: 0, fontSize: '1rem', fontFamily: "'Space Grotesk', sans-serif" }}>Sprint mode</h3>
      </div>
      <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.82rem', lineHeight: 1.55 }}>
        Short on time? Tell Drilly how long you have and get the single highest-value thing to do.
      </p>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {SPRINT_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => planSprint(preset)}
            aria-pressed={plan?.minutes === preset}
            style={{
              padding: '8px 12px', borderRadius: 999, cursor: 'pointer',
              fontWeight: 700, fontSize: '0.8rem',
              background: plan?.minutes === preset ? 'rgba(108,92,231,0.25)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${plan?.minutes === preset ? 'rgba(139,124,246,0.7)' : 'rgba(255,255,255,0.1)'}`,
              color: plan?.minutes === preset ? '#F8F7FF' : '#A29BCC',
            }}
          >
            {preset}m
          </button>
        ))}
        <form
          onSubmit={(event) => { event.preventDefault(); if (customIsValid) planSprint(Number(minutes)) }}
          style={{ display: 'flex', gap: 6, alignItems: 'center' }}
        >
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={120}
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            placeholder="Min"
            aria-label="Custom minutes"
            style={{ width: 72, padding: '8px 10px' }}
          />
          <button type="submit" className="btn btn-ghost btn-sm" disabled={!customIsValid}>
            Plan
          </button>
        </form>
      </div>

      {loading && <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.82rem' }}>Picking the best use of your minutes…</p>}
      {error && <p role="alert" style={{ margin: 0, color: '#FCA5A5', fontSize: '0.82rem' }}>{error}</p>}

      {plan && (
        <div className="animate-fade-up" style={{ padding: 14, borderRadius: 12, background: 'rgba(0,210,160,0.08)', border: '1px solid rgba(0,210,160,0.35)' }}>
          <strong style={{ display: 'block', color: '#00D2A0', fontSize: '0.9rem' }}>{plan.title}</strong>
          <p style={{ margin: '6px 0 4px', color: '#F8F7FF', fontSize: '0.85rem', fontWeight: 600, lineHeight: 1.5 }}>{plan.headline}</p>
          <ol style={{ margin: '4px 0 10px', paddingLeft: 18, color: '#E0DFF8', fontSize: '0.8rem', lineHeight: 1.6 }}>
            {plan.steps.map((step, index) => (
              <li key={`${step.action}-${index}`}>
                <strong>{step.minutes} min · {step.action}</strong> — {step.detail}
              </li>
            ))}
          </ol>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <button
              type="button"
              onClick={() => timer.start(plan.minutes)}
              className="btn btn-ghost btn-sm"
              style={{ fontWeight: 700 }}
            >
              {timer.active ? 'Restart timer' : `Start ${plan.minutes} min`}
            </button>
            {timer.active && (
              <>
                <span
                  role="timer"
                  aria-live="off"
                  style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800, fontSize: '1.1rem', color: timer.done ? '#00D2A0' : '#93C5FD' }}
                >
                  {timer.done ? 'Block complete' : `${formatClock(timer.remaining)} left`}
                </span>
                {!timer.done && (
                  <button type="button" onClick={timer.toggle} className="btn btn-ghost btn-sm">
                    {timer.paused ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button type="button" onClick={timer.stop} className="btn btn-ghost btn-sm">Exit</button>
              </>
            )}
          </div>

          <Link href={plan.href} className="btn btn-primary btn-sm" style={{ width: '100%', textAlign: 'center' }}>
            Start now →
          </Link>
        </div>
      )}
    </div>
  )
}
