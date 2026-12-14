'use client'
import { hapticImpact, hapticNotify, vibrate } from '@/lib/native/haptics'
import { keepStreak } from '@/lib/study/keep-streak'
import CountUp from '@/components/CountUp'
import { Check as IconCheck } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/layout/Sidebar'

const STORAGE_KEY = 'fmge-mock-v1'
const SECONDS_PER_QUESTION = 60

function fmtClock(totalSeconds) {
  const s = Math.max(0, totalSeconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`
}

function loadSaved() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export default function FmgeMockPage() {
  const [phase, setPhase] = useState('loading') // loading | intro | running | submitting | result | error
  const [error, setError] = useState('')
  const [paper, setPaper] = useState(null) // { seed, size, questions }
  const [startedAt, setStartedAt] = useState(null)
  const [answers, setAnswers] = useState({})
  const [flags, setFlags] = useState({})
  const [timings, setTimings] = useState({})
  const [index, setIndex] = useState(0)
  const [now, setNow] = useState(Date.now())
  const [result, setResult] = useState(null)
  const [reviewFilter, setReviewFilter] = useState('all')
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const pageEnteredAt = useRef(Date.now())

  // Restore an unfinished paper after a refresh; a 5-hour paper must survive reloads.
  useEffect(() => {
    const saved = loadSaved()
    if (saved?.paper && saved?.startedAt && !saved?.submitted) {
      setPaper(saved.paper)
      setStartedAt(saved.startedAt)
      setAnswers(saved.answers || {})
      setFlags(saved.flags || {})
      setTimings(saved.timings || {})
      setIndex(saved.index || 0)
      setPhase('running')
    } else {
      setPhase('intro')
    }
  }, [])

  useEffect(() => {
    if (phase !== 'running' || !paper) return
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
      paper, startedAt, answers, flags, timings, index,
    }))
  }, [phase, paper, startedAt, answers, flags, timings, index])

  const totalSeconds = paper ? paper.size * SECONDS_PER_QUESTION : 0
  const elapsed = startedAt ? Math.floor((now - startedAt) / 1000) : 0
  const remaining = totalSeconds - elapsed

  useEffect(() => {
    if (phase !== 'running') return undefined
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [phase])

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers])
  const expectedByNow = Math.min(paper?.size || 0, Math.floor(elapsed / SECONDS_PER_QUESTION))
  const paceDelta = answeredCount - expectedByNow

  // Credit time to the question on screen whenever the candidate moves away.
  const creditTime = useCallback((questionId) => {
    const since = pageEnteredAt.current
    const spent = Date.now() - since
    pageEnteredAt.current = Date.now()
    if (!questionId) return
    setTimings((prev) => ({ ...prev, [questionId]: (prev[questionId] || 0) + spent }))
  }, [])

  const goTo = useCallback((next) => {
    if (!paper) return
    const bounded = Math.max(0, Math.min(paper.size - 1, next))
    creditTime(paper.questions[index]?.id)
    setIndex(bounded)
  }, [paper, index, creditTime])

  const choose = useCallback((letter) => {
    if (!paper) return
    const qid = paper.questions[index]?.id
    if (!qid) return
    hapticImpact('light')
    setAnswers((prev) => ({ ...prev, [qid]: letter }))
  }, [paper, index])

  async function startPaper() {
    setError('')
    setPhase('loading')
    try {
      const res = await fetch('/api/fmge/mock', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not load the paper')
      const fresh = { seed: data.seed, size: data.size, questions: data.questions }
      setPaper(fresh)
      setAnswers({})
      setFlags({})
      setTimings({})
      setIndex(0)
      const t = Date.now()
      setStartedAt(t)
      setNow(t)
      pageEnteredAt.current = t
      setPhase('running')
    } catch (e) {
      setError(e.message)
      setPhase('error')
    }
  }

  const submit = useCallback(async () => {
    if (!paper) return
    creditTime(paper.questions[index]?.id)
    setPhase('submitting')
    setConfirmSubmit(false)
    try {
      const res = await fetch('/api/fmge/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seed: paper.seed, answers, timings }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not grade the paper')
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ submitted: true }))
      setResult(data)
      vibrate('submit')
      hapticNotify('success')
      if (Object.keys(answers).length) keepStreak()
      setPhase('result')
    } catch (e) {
      setError(e.message)
      setPhase('error')
    }
  }, [paper, answers, timings, index, creditTime])

  // Time up: submit whatever was answered rather than lose the paper.
  useEffect(() => {
    if (phase === 'running' && paper && remaining <= 0) submit()
  }, [phase, paper, remaining, submit])

  // Keyboard: a-d answer, arrows move, f flags.
  useEffect(() => {
    if (phase !== 'running') return undefined
    function onKey(e) {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      const k = e.key.toLowerCase()
      if (['a', 'b', 'c', 'd'].includes(k)) choose(k)
      else if (e.key === 'ArrowRight') goTo(index + 1)
      else if (e.key === 'ArrowLeft') goTo(index - 1)
      else if (k === 'f') {
        const qid = paper?.questions[index]?.id
        if (qid) setFlags((prev) => ({ ...prev, [qid]: !prev[qid] }))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, choose, goTo, index, paper])

  function restart() {
    window.localStorage.removeItem(STORAGE_KEY)
    setResult(null)
    setPaper(null)
    setPhase('intro')
  }

  const shell = (children) => (
    <div style={{ display: 'flex', minHeight: '100dvh', background: '#0F0A1A', color: '#F4F1FF', fontFamily: "'Inter',sans-serif" }}>
      <Sidebar />
      <main style={{ flex: 1, padding: '28px 24px', maxWidth: 980, margin: '0 auto', width: '100%' }}>
        {children}
      </main>
    </div>
  )

  if (phase === 'loading' || phase === 'submitting') {
    return shell(<p style={{ color: '#A29BCC' }}>{phase === 'loading' ? 'Preparing your paper…' : 'Grading your paper…'}</p>)
  }

  if (phase === 'error') {
    return shell(
      <div>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>That didn&apos;t work</h1>
        <p style={{ color: '#FCA5A5', margin: '12px 0' }}>{error}</p>
        <button onClick={() => setPhase(paper ? 'running' : 'intro')} style={btn('#6C5CE7')}>Back</button>
      </div>,
    )
  }

  if (phase === 'intro') {
    return shell(
      <div style={{ maxWidth: 680 }}>
        <Link href="/fmge" style={{ color: '#A29BCC', fontSize: '0.9rem' }}>← FMGE Prep</Link>
        <h1 style={{ fontSize: '2rem', fontWeight: 800, margin: '12px 0 8px' }}>FMGE timed mock</h1>
        <p style={{ color: '#A29BCC', lineHeight: 1.6, marginBottom: 18 }}>
          Up to 300 one-mark questions, no negative marking, one minute per question (300 minutes in total),
          just like the exam&apos;s pacing. You need half the paper correct to pass (150/300 on a full paper).
        </p>
        <ul style={{ color: '#D9D4F5', lineHeight: 1.8, margin: '0 0 18px 18px' }}>
          <li>Questions come from the FMGE PYQ bank: ENT, Microbiology and Pathology for now.</li>
          <li>The timer keeps running if you refresh; your answers are saved on this device.</li>
          <li>Press <b>a–d</b> to answer, <b>←/→</b> to move, <b>f</b> to flag for review.</li>
          <li>Unanswered questions score zero. Submit early if you finish.</li>
        </ul>
        <button onClick={startPaper} style={btn('#6C5CE7')}>Start mock</button>
      </div>,
    )
  }

  if (phase === 'result' && result) {
    const visible = result.review.filter((row) => {
      if (reviewFilter === 'wrong') return !row.isCorrect && row.selected !== null
      if (reviewFilter === 'unanswered') return row.selected === null
      return true
    })
    const pct = result.total ? Math.round((result.correct / result.total) * 100) : 0
    return shell(
      <div>
        <Link href="/fmge" style={{ color: '#A29BCC', fontSize: '0.9rem' }}>← FMGE Prep</Link>
        <div style={{ ...card, marginTop: 12, borderColor: result.passed ? '#10B981' : '#EF4444' }}>
          <div style={{ fontSize: '0.85rem', color: '#A29BCC' }}>Your result</div>
          <div style={{ fontSize: '2.6rem', fontWeight: 800 }}><CountUp value={result.correct} />/{result.total} <span style={{ fontSize: '1.2rem', color: '#A29BCC' }}>({pct}%)</span></div>
          <div style={{ fontWeight: 700, color: result.passed ? '#34D399' : '#FCA5A5' }}>
            {result.passed ? `Above the pass line of ${result.pass_line}` : `Below the pass line of ${result.pass_line} by ${result.pass_line - result.correct}`}
          </div>
          <div style={{ color: '#A29BCC', fontSize: '0.85rem', marginTop: 6 }}>
            {result.unanswered} unanswered · {result.recorded} {result.recorded === 1 ? 'answer' : 'answers'} saved to your coach
          </div>
        </div>

        <h2 style={h2}>By subject</h2>
        <div style={{ display: 'grid', gap: 8 }}>
          {result.by_subject.map((s) => {
            const p = s.total ? Math.round((s.correct / s.total) * 100) : 0
            return (
              <div key={s.subject} style={{ ...card, padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                  <span>{s.subject}</span><span>{s.correct}/{s.total} · {p}%</span>
                </div>
                <div style={{ height: 6, background: 'rgba(255,255,255,0.08)', borderRadius: 4, marginTop: 8 }}>
                  <div style={{ width: `${p}%`, height: '100%', borderRadius: 4, background: p >= 50 ? '#10B981' : '#F59E0B' }} />
                </div>
              </div>
            )
          })}
        </div>

        <h2 style={h2}>Review</h2>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {[['all', 'All'], ['wrong', 'Wrong'], ['unanswered', 'Unanswered']].map(([key, label]) => (
            <button key={key} onClick={() => setReviewFilter(key)} style={chip(reviewFilter === key)}>{label}</button>
          ))}
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          {visible.map((row, i) => (
            <div key={row.id} style={{ ...card, padding: 14 }}>
              <div style={{ fontSize: '0.75rem', color: '#A29BCC', marginBottom: 6 }}>{row.subject} · {row.topic}</div>
              <div style={{ fontWeight: 600, marginBottom: 8, lineHeight: 1.5 }}>{i + 1}. {row.question}</div>
              {row.options.map((o) => (
                <div key={o.id} style={{
                  padding: '6px 10px', borderRadius: 8, marginBottom: 4, fontSize: '0.9rem',
                  background: o.id === row.correct ? 'rgba(16,185,129,0.15)' : o.id === row.selected ? 'rgba(239,68,68,0.15)' : 'transparent',
                }}>
                  <b>{o.id.toUpperCase()}.</b> {o.text}
                  {o.id === row.correct && <span style={{ color: '#34D399' }}> <IconCheck size="1em" aria-hidden="true" /></span>}
                  {o.id === row.selected && o.id !== row.correct && <span style={{ color: '#FCA5A5' }}> your answer</span>}
                </div>
              ))}
              {row.explanation && <p style={{ color: '#C4BEE8', fontSize: '0.88rem', marginTop: 8, lineHeight: 1.5 }}>{row.explanation}</p>}
            </div>
          ))}
          {visible.length === 0 && <p style={{ color: '#A29BCC' }}>Nothing in this filter.</p>}
        </div>
        <button onClick={restart} style={{ ...btn('#6C5CE7'), marginTop: 20 }}>Take another mock</button>
      </div>,
    )
  }

  // Running
  const q = paper.questions[index]
  const selected = answers[q.id]
  const flagged = !!flags[q.id]
  const unanswered = paper.size - answeredCount
  const paceText = paceDelta >= 0
    ? `On pace (+${paceDelta})`
    : `Behind pace (${paceDelta})`

  return shell(
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: '0.8rem', color: '#A29BCC' }}>Question {index + 1} of {paper.size} · {answeredCount} answered · {unanswered} left</div>
          <div style={{ fontSize: '0.8rem', color: paceDelta >= 0 ? '#34D399' : '#FCA5A5' }}>{paceText}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: remaining < 600 ? '#FCA5A5' : '#F4F1FF' }}>{fmtClock(remaining)}</div>
          <div style={{ fontSize: '0.75rem', color: '#A29BCC' }}>time left</div>
        </div>
      </div>

      <div style={{ height: 4, background: 'rgba(255,255,255,0.08)', borderRadius: 4, marginBottom: 16 }}>
        <div style={{ width: `${(answeredCount / paper.size) * 100}%`, height: '100%', background: '#6C5CE7', borderRadius: 4 }} />
      </div>

      <div style={card}>
        <div style={{ fontSize: '0.75rem', color: '#A29BCC', marginBottom: 8 }}>{q.subject} · {q.topic}</div>
        <div style={{ fontSize: '1.05rem', lineHeight: 1.6, marginBottom: 16, fontWeight: 500 }}>{q.question}</div>
        <div style={{ display: 'grid', gap: 8 }}>
          {q.options.map((o) => (
            <button
              key={o.id}
              onClick={() => choose(o.id)}
              style={{
                textAlign: 'left', padding: '12px 14px', borderRadius: 10, cursor: 'pointer', color: '#F4F1FF',
                border: `1.5px solid ${selected === o.id ? '#6C5CE7' : 'rgba(255,255,255,0.1)'}`,
                background: selected === o.id ? 'rgba(108,92,231,0.2)' : 'rgba(255,255,255,0.03)',
                fontSize: '0.95rem',
              }}
            >
              <b style={{ marginRight: 8 }}>{o.id.toUpperCase()}</b>{o.text}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => goTo(index - 1)} disabled={index === 0} style={btn('rgba(255,255,255,0.08)', index === 0)}>← Prev</button>
          <button onClick={() => goTo(index + 1)} disabled={index === paper.size - 1} style={btn('rgba(255,255,255,0.08)', index === paper.size - 1)}>Next →</button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setFlags((p) => ({ ...p, [q.id]: !flagged }))} style={btn(flagged ? '#F59E0B' : 'rgba(255,255,255,0.08)')}>{flagged ? 'Flagged' : 'Flag'}</button>
          <button onClick={() => setConfirmSubmit(true)} style={btn('#10B981')}>Submit</button>
        </div>
      </div>

      <div style={{ ...card, marginTop: 18, padding: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(38px, 1fr))', gap: 6 }}>
          {paper.questions.map((item, i) => {
            const isAnswered = answers[item.id] !== undefined
            const isFlag = !!flags[item.id]
            const isCurrent = i === index
            return (
              <button
                key={item.id}
                onClick={() => goTo(i)}
                style={{
                  height: 36, borderRadius: 8, fontSize: '0.75rem', cursor: 'pointer', color: '#F4F1FF',
                  border: isCurrent ? '2px solid #A29BCC' : '1px solid rgba(255,255,255,0.1)',
                  background: isFlag ? 'rgba(245,158,11,0.3)' : isAnswered ? 'rgba(108,92,231,0.35)' : 'rgba(255,255,255,0.03)',
                }}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
      </div>

      {confirmSubmit && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 50 }}>
          <div style={{ ...card, maxWidth: 420 }}>
            <h3 style={{ fontWeight: 800, marginBottom: 8 }}>Submit the mock?</h3>
            <p style={{ color: '#A29BCC', marginBottom: 16 }}>
              {unanswered > 0 ? `${unanswered} questions are unanswered and will score zero.` : 'All questions answered.'} You cannot change answers after submitting.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button onClick={() => setConfirmSubmit(false)} style={btn('rgba(255,255,255,0.08)')}>Keep going</button>
              <button onClick={submit} style={btn('#10B981')}>Submit now</button>
            </div>
          </div>
        </div>
      )}
    </div>,
  )
}

const card = {
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 14,
  padding: 18,
}
const h2 = { fontSize: '1.1rem', fontWeight: 800, margin: '24px 0 10px' }
function btn(bg, disabled = false) {
  return {
    background: bg, color: '#fff', border: 'none', borderRadius: 10, padding: '10px 16px',
    fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1,
  }
}
function chip(active) {
  return {
    padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontSize: '0.85rem', color: '#F4F1FF',
    border: '1px solid rgba(255,255,255,0.12)', background: active ? 'rgba(108,92,231,0.35)' : 'transparent',
  }
}
