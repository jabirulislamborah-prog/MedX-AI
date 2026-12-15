'use client'
import { FlaskConical as IconFlaskConical, Layers as IconLayers, Target as IconTarget } from 'lucide-react'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { SAMPLE_PACK_META } from '@/lib/samples/rights'

export default function SamplePackCard({ sample = null, style = {} }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const lesson = sample?.lessons?.[0] || null
  const counts = sample?.generated_assets || {}
  const cards = Number(counts.flashcards) || 0
  const questions = Number(counts.questions) || 0

  async function startSample() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/sample-pack', { method: 'POST' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.lesson_id) {
        throw new Error(data.error || 'Could not start the sample lesson. Please try again.')
      }
      router.push(`/learn/lesson/${data.lesson_id}`)
    } catch (startError) {
      setError(startError.message || 'Could not start the sample lesson. Please try again.')
      setLoading(false)
    }
  }

  const licence = (
    <p style={{ margin: '14px 0 0', color: '#6B6490', fontSize: '0.72rem', lineHeight: 1.5 }}>
      Original MedDrill content ·{' '}
      <a
        href={SAMPLE_PACK_META.rights.licenseUrl}
        target="_blank"
        rel="noreferrer"
        style={{ color: '#8B7CF6', textDecoration: 'underline' }}
      >
        {SAMPLE_PACK_META.rights.license}
      </a>
      {' '}· Educational use only
    </p>
  )

  if (lesson) {
    return (
      <section
        className="card"
        style={{
          padding: 24,
          border: '1.5px solid rgba(0,210,160,0.35)',
          background: 'linear-gradient(135deg, rgba(0,210,160,0.1), rgba(108,92,231,0.08))',
          ...style,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 220, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{ padding: '3px 10px', borderRadius: 999, background: 'rgba(0,210,160,0.15)', border: '1px solid rgba(0,210,160,0.3)', color: '#00D2A0', fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                Sample pack · Free
              </span>
              {lesson.is_completed && (
                <span className="badge badge-success" style={{ fontSize: '0.68rem' }}>Lesson complete</span>
              )}
            </div>
            <h2 style={{ fontSize: '1.15rem', margin: '0 0 6px', fontFamily: "'Space Grotesk',sans-serif" }}>
              <IconFlaskConical size="1em" aria-hidden="true" /> {SAMPLE_PACK_META.title}
            </h2>
            <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.86rem', lineHeight: 1.6, maxWidth: 620 }}>
              {SAMPLE_PACK_META.description}
            </p>
          </div>
          <div style={{ color: '#6B6490', fontSize: '0.75rem', textAlign: 'right', flexShrink: 0 }}>
            {lesson.total_questions} lesson questions<br />{cards} flashcards · {questions} QBank
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
          <Link href={`/learn/lesson/${lesson.id}`} className="btn btn-primary btn-sm">
            {lesson.is_completed ? 'Revisit lesson' : 'Start lesson'} →
          </Link>
          {cards > 0 && (
            <Link href={`/flashcards?source=materials&doc=${sample.id}`} className="btn btn-ghost btn-sm">
              <IconLayers size="1em" aria-hidden="true" /> Review {cards} cards
            </Link>
          )}
          {questions > 0 && (
            <Link href={`/qbank?source=materials&doc=${sample.id}`} className="btn btn-ghost btn-sm">
              <IconTarget size="1em" aria-hidden="true" /> Practice {questions} questions
            </Link>
          )}
        </div>
        {licence}
      </section>
    )
  }

  return (
    <section
      className="card"
      style={{
        padding: 24,
        border: '1.5px solid rgba(108,92,231,0.4)',
        background: 'linear-gradient(135deg, rgba(108,92,231,0.12), rgba(0,210,160,0.06))',
        ...style,
      }}
    >
      <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ width: 58, height: 58, borderRadius: 16, background: 'rgba(108,92,231,0.18)', border: '1px solid rgba(139,124,246,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', flexShrink: 0 }}>
          <IconFlaskConical size="1em" aria-hidden="true" />
        </div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ color: '#00D2A0', fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 5 }}>
            New here? No upload needed
          </div>
          <h2 style={{ fontSize: '1.12rem', margin: '0 0 5px', fontFamily: "'Space Grotesk',sans-serif" }}>
            Try a {SAMPLE_PACK_META.estimatedMinutes}-minute sample lesson
          </h2>
          <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.86rem', lineHeight: 1.6 }}>
            Learn how the body sets blood pressure, then review the flashcards and try board-style questions. The full study loop, without uploading a document first.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={startSample}
          disabled={loading}
          style={{ flexShrink: 0, opacity: loading ? 0.7 : 1 }}
        >
          {loading ? 'Preparing…' : 'Start sample lesson →'}
        </button>
      </div>
      {error && <p role="alert" style={{ color: '#FCA5A5', fontSize: '0.82rem', margin: '12px 0 0' }}>{error}</p>}
      {licence}
    </section>
  )
}
