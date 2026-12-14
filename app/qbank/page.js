'use client'
import { BookOpen as IconBookOpen, Brain as IconBrain, Check as IconCheck, CircleCheck as IconCircleCheck, CircleX as IconCircleX, File as IconFile, Flag as IconFlag, Flame as IconFlame, Heart as IconHeart, Inbox as IconInbox, PartyPopper as IconPartyPopper, RotateCcw as IconRotateCcw, Star as IconStar, Target as IconTarget, TrendingUp as IconTrendingUp, Upload as IconUpload, X as IconX } from 'lucide-react'
import { Suspense, useState, useEffect, useRef, useMemo } from 'react'
import Sidebar from '@/components/layout/Sidebar'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Celebration, { NotificationToast, Hearts } from '@/components/Celebration'
import { QBANK_QUESTIONS } from '@/lib/data/qbank'
import { hapticNotify } from '@/lib/native/haptics'
import { shareContent } from '@/lib/native/share'

function QBankContent() {
  const searchParams = useSearchParams()
  const source = searchParams.get('source') || 'select'
  const exam = searchParams.get('exam')
  const docId = searchParams.get('doc')
  const curatedSubject = searchParams.get('subject')
  // The coach deep-links a single weak topic here: /qbank?source=general&topic=…
  const topicFilter = searchParams.get('topic')
  const searchQuery = searchParams.toString()
  const materialFilters = useMemo(() => {
    const params = new URLSearchParams(searchQuery)
    const filters = ['exam', 'year', 'topic'].reduce((values, key) => {
      const value = params.get(key)
      if (value) values[key] = value
      return values
    }, {})
    const questionSource = params.get('question_source')
    if (questionSource) filters.source = questionSource
    return filters
  }, [searchQuery])
  const hasMaterialFilters = Object.keys(materialFilters).length > 0
  
  const [questions, setQuestions] = useState([])
  const [current, setCurrent] = useState(0)
  const [selected, setSelected] = useState(null)
  const [answered, setAnswered] = useState(false)
  const [loading, setLoading] = useState(true)
  const [score, setScore] = useState({ correct: 0, total: 0 })
  const [done, setDone] = useState(false)
  const [hearts, setHearts] = useState(5)
  const [xp, setXp] = useState(0)
  const [xpEarned, setXpEarned] = useState(0)
  const [toast, setToast] = useState(null)
  const [celebration, setCelebration] = useState(null)
  const [streak, setStreak] = useState(0)
  const [documents, setDocuments] = useState([])
  const startTimeRef = useRef(0)
  const [streakBonus, setStreakBonus] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [focusPaused, setFocusPaused] = useState(false)
  const [focusSeconds, setFocusSeconds] = useState(0)
  const [focusComplete, setFocusComplete] = useState(false)
  const focusEndsAtRef = useRef(null)

  useEffect(() => {
    if (!focusMode || focusPaused || focusComplete) return

    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((focusEndsAtRef.current - Date.now()) / 1000))
      setFocusSeconds(remaining)
      if (remaining === 0) setFocusComplete(true)
    }, 1000)

    return () => clearInterval(timer)
  }, [focusMode, focusPaused, focusComplete])

  useEffect(() => {
    if (source === 'select') return
    if (source === 'materials') {
      fetch('/api/documents/list', { cache: 'no-store' }).then(r => r.json()).then(d => {
        if (Array.isArray(d.documents)) setDocuments(d.documents.filter(doc => doc.status === 'ready' && doc.generated_assets?.questions > 0))
      }).catch(() => {})
    }
  }, [source])

  useEffect(() => {
    if (source === 'select' || (source === 'materials' && !docId && !hasMaterialFilters)) return
    
    async function load() {
      setLoading(true)
      
      if (source === 'general') {
        let filtered = [...QBANK_QUESTIONS]
        if (exam) {
          const examCode = exam.toLowerCase()
          filtered = filtered.filter(q => (q.exam || '').toLowerCase() === examCode)
        }
        if (topicFilter) {
          const wanted = topicFilter.trim().toLowerCase()
          filtered = filtered.filter(q => (q.topic || '').trim().toLowerCase() === wanted)
        }
        filtered = filtered.sort(() => Math.random() - 0.5).slice(0, 20)
        const normalizedQuestions = filtered.map(question => {
          const correctOptionId = question.correct ?? question.correct_answer
          return {
            ...question,
            correct_option_id: correctOptionId,
            options: Array.isArray(question.options)
              ? question.options.map(option => ({
                  id: option.id,
                  text: option.text,
                  is_correct: option.is_correct ?? option.correct ?? option.id === correctOptionId,
                }))
              : question.options,
          }
        })
        console.log('[QBank] Loaded', normalizedQuestions.length, 'questions from', exam || 'general')
        setQuestions(normalizedQuestions)
      } else if (source === 'curated') {
        try {
          const params = new URLSearchParams({ type: 'questions', subject: curatedSubject || '' })
          const response = await fetch(`/api/curated-text?${params.toString()}`, { cache: 'no-store' })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || 'Could not load this question bank.')
          setQuestions((data.questions || []).map(question => ({
            ...question,
            options: question.options.map(option => ({ ...option, is_correct: false })),
          })))
        } catch (error) {
          setToast({ message: error.message || 'Could not load this question bank.', type: 'streak' })
          setQuestions([])
        }
      } else if (source === 'materials') {
        try {
          const params = new URLSearchParams({ limit: '100' })
          if (docId) params.set('doc', docId)
          for (const [key, value] of Object.entries(materialFilters)) params.set(key, value)
          const res = await fetch(`/api/qbank/generate?${params.toString()}`, { cache: 'no-store' })
          const data = await res.json()
          if (!res.ok) throw new Error(data.error || 'Could not load these questions.')
          setQuestions(data.questions || [])
        } catch (e) {
          console.error('[QBank] API error:', e)
          setToast({ message: e.message || 'Could not load questions.', type: 'streak' })
          setQuestions([])
        }
      }
      
      setLoading(false)
      startTimeRef.current = new Date().getTime()
    }
    load()
  }, [source, exam, docId, curatedSubject, topicFilter, materialFilters, hasMaterialFilters])

  const q = questions[current]

  async function handleSelect(opt) {
    if (answered || !q || focusComplete) return
    const timeTaken = new Date().getTime() - startTimeRef.current
    let isCorrect = opt.is_correct === true
    let alreadyAnswered = false
    let selectedOptionId = opt.id

    if (source === 'curated') {
      try {
        const response = await fetch('/api/curated-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: curatedSubject, question_id: q.id, selected_option_id: opt.id, time_taken_ms: timeTaken }),
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok) {
          setToast({ message: result.error || 'Your answer could not be checked.', type: 'streak' })
          return
        }
        isCorrect = result.is_correct
        setQuestions(existing => existing.map(question => question.id === q.id
          ? {
              ...question,
              explanation: result.explanation,
              answer_text: result.answer_text,
              options: question.options.map(option => ({ ...option, is_correct: option.id === result.correct_option_id })),
            }
          : question))
      } catch {
        setToast({ message: 'Your answer could not be checked. Check your connection and try again.', type: 'streak' })
        return
      }
    } else if (source === 'general') {
      // Grade through the server so the attempt Drilly remembers is the one the
      // answer key actually supports, not the browser's opinion.
      try {
        const response = await fetch('/api/qbank/general', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question_id: q.id, selected_option_id: opt.id, time_taken_ms: timeTaken }),
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok) {
          setToast({ message: result.error || 'Your answer could not be checked.', type: 'streak' })
          return
        }
        isCorrect = result.is_correct === true
        setQuestions(existing => existing.map(question => question.id === q.id
          ? {
              ...question,
              explanation: result.explanation || question.explanation,
              options: (Array.isArray(question.options) ? question.options : []).map(option => ({
                ...option,
                is_correct: option.id === result.correct_option_id,
              })),
            }
          : question))
      } catch {
        setToast({ message: 'Your answer could not be checked. Check your connection and try again.', type: 'streak' })
        return
      }
    } else if (source === 'materials') {
      try {
        const response = await fetch('/api/qbank/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question_id: q.id, selected_option_id: opt.id, time_taken_ms: timeTaken }),
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok) {
          setToast({ message: result.error || 'Your answer could not be saved. Please try again.', type: 'streak' })
          return
        }
        isCorrect = result.is_correct
        alreadyAnswered = result.already_answered === true
        selectedOptionId = result.selected_option_id || opt.id
        const awarded = Number(result.xp_awarded) || 0
        setXp(value => value + awarded)
        setXpEarned(value => value + awarded)
        if (awarded > 0) {
          setCelebration('xp')
          setToast({ message: `+${awarded} XP`, type: 'xp' })
        }
        setQuestions(existing => existing.map(question => question.id === q.id
          ? {
              ...question,
              correct_option_id: result.correct_option_id,
              explanation_brief: result.explanation_brief,
              selected_option_id: result.selected_option_id,
              already_answered: result.already_answered,
              options: (Array.isArray(question.options) ? question.options : JSON.parse(question.options)).map(option => ({
                id: option.id,
                text: option.text,
                is_correct: option.id === result.correct_option_id,
              })),
            }
          : question))
      } catch {
        setToast({ message: 'Your answer could not be saved. Check your connection and try again.', type: 'streak' })
        return
      }
    }
    setSelected(selectedOptionId)
    setAnswered(true)
    hapticNotify(isCorrect ? 'success' : 'error')
    
    if (isCorrect) {
      setScore(s => ({ correct: s.correct + 1, total: s.total + 1 }))
      const gained = source === 'materials' ? 0 : 15 + (streakBonus ? 5 : 0)
      if (gained) {
        setXp(x => x + gained)
        setXpEarned(value => value + gained)
        setCelebration('xp')
        setToast({ message: `+${gained} XP ${streakBonus ? 'streak bonus' : ''}`, type: 'xp' })
      }
      if (!alreadyAnswered) {
        setStreak(s => s + 1)
        setStreakBonus(s >= 4)
      }
      if (source === 'materials' && !alreadyAnswered) {
        await fetch('/api/profile/streak', { method: 'POST' }).catch(() => {})
      }
      if (source !== 'materials') setTimeout(() => setCelebration(null), 800)
    } else {
      setScore(s => ({ ...s, total: s.total + 1 }))
      if (source !== 'materials' || !alreadyAnswered) setHearts(h => Math.max(0, h - 1))
      if (!alreadyAnswered) {
        setStreak(0)
        setStreakBonus(false)
        setCelebration('wrong')
        setToast({ message: 'Wrong answer — lose a heart!', type: 'streak' })
        setTimeout(() => setCelebration(null), 600)
      }
    }

  }

  function startFocusSession(minutes) {
    const seconds = minutes * 60
    setFocusSeconds(seconds)
    setFocusComplete(false)
    setFocusPaused(false)
    focusEndsAtRef.current = Date.now() + seconds * 1000
    setFocusMode(true)
  }

  function pauseFocusSession() {
    if (!focusEndsAtRef.current) return
    setFocusSeconds(Math.max(0, Math.ceil((focusEndsAtRef.current - Date.now()) / 1000)))
    setFocusPaused(true)
  }

  function resumeFocusSession() {
    focusEndsAtRef.current = Date.now() + focusSeconds * 1000
    setFocusPaused(false)
  }

  function endFocusSession() {
    setFocusMode(false)
    setFocusPaused(false)
    setFocusComplete(false)
    focusEndsAtRef.current = null
  }

  function next() {
    if (focusComplete) return
    setSelected(null); setAnswered(false)
    if (current + 1 >= questions.length) {
      setDone(true)
      if (score.correct / questions.length >= 0.7) setCelebration('confetti')
    } else {
      setCurrent(c => c + 1)
      startTimeRef.current = new Date().getTime()
    }
  }

  if (source === 'select') {
    return <QBankSelector />
  }

  if (source === 'materials' && !docId && !hasMaterialFilters) {
    return <MaterialDocsSelector documents={documents} />
  }

  if (loading) return (
    <div style={{ minHeight: '100dvh', background: '#0F0A1A', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#A29BCC', flexDirection: 'column', gap: 16 }}>
      <div style={{ fontSize: '3rem', animation: 'bounce 2s infinite' }}><IconTarget size="1em" aria-hidden="true" /></div>
      <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: '1.2rem' }}>Loading your drill...</div>
    </div>
  )

  if (!questions.length) return (
    <div style={{ display: 'flex' }}>
      <Sidebar />
      <main className="main-content" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh', padding: '32px' }}>
        <div style={{ textAlign: 'center', maxWidth: 400 }}>
          <div style={{ fontSize: '4rem', marginBottom: 16 }}><IconInbox size="1em" aria-hidden="true" /></div>
          <h2 style={{ marginBottom: 12 }}>No questions available</h2>
          <p style={{ color: '#A29BCC', marginBottom: 24 }}>Try another source.</p>
          <Link href="/qbank" className="btn btn-ghost">← Choose Source</Link>
        </div>
      </main>
    </div>
  )

  if (done) return (
    <div style={{ minHeight: '100dvh', background: '#0F0A1A', color: '#F8F7FF', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="card animate-zoom" style={{ textAlign: 'center', padding: 48, maxWidth: 480 }}>
        <div style={{ fontSize: '5rem', marginBottom: 16 }}>{score.correct / questions.length >= 0.8 ? <IconPartyPopper size="1em" aria-hidden="true" /> : score.correct / questions.length >= 0.6 ? <IconTrendingUp size="1em" aria-hidden="true" /> : <IconBookOpen size="1em" aria-hidden="true" />}</div>
        <h2 style={{ marginBottom: 8 }}>Session Complete!</h2>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '3rem', fontWeight: 800, color: score.correct / questions.length >= 0.7 ? '#00D2A0' : '#FF6B6B', margin: '16px 0', letterSpacing: '-0.04em' }}>
          {score.correct}/{questions.length}
        </div>
        <p style={{ color: '#A29BCC', marginBottom: 20 }}>{Math.round(score.correct / questions.length * 100)}% accuracy</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <span style={{ padding: '8px 16px', borderRadius: 999, background: 'rgba(0,210,160,0.1)', border: '1px solid rgba(0,210,160,0.3)', color: '#00D2A0', fontWeight: 700 }}><IconStar size="1em" aria-hidden="true" /> {xpEarned} XP earned</span>
          <span style={{ padding: '8px 16px', borderRadius: 999, background: 'rgba(255,107,107,0.1)', border: '1px solid rgba(255,107,107,0.3)', color: '#FF6B6B', fontWeight: 700 }}><IconHeart size="1em" aria-hidden="true" /> {hearts} hearts left</span>
        </div>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => { setCurrent(0); setScore({ correct: 0, total: 0 }); setDone(false); setSelected(null); setAnswered(false); setHearts(5); setXp(0); setXpEarned(0); setStreak(0) }}>
            <IconRotateCcw size="1em" aria-hidden="true" /> Try Again
          </button>
          <Link href="/qbank" className="btn btn-ghost">Choose Source</Link>
          <button className="btn btn-ghost" onClick={() => shareContent({
            title: 'MedDrill QBank',
            text: `I scored ${score.correct}/${questions.length} (${Math.round(score.correct / questions.length * 100)}%) on a MedDrill QBank drill.`,
          })}><IconUpload size="1em" aria-hidden="true" /> Share</button>
        </div>
      </div>
    </div>
  )

  if (!q) return null
  const opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options
  const focusTimerLabel = `${Math.floor(focusSeconds / 60)}:${String(focusSeconds % 60).padStart(2, '0')}`
  const focusPalette = focusMode ? { background: '#07111F', color: '#E6F0FF' } : {}

  return (
    <div data-focus-mode={focusMode ? 'active' : undefined} style={{ display: 'flex', minHeight: '100dvh', ...focusPalette }}>

      {!focusMode && <Sidebar />}
      <main className="main-content" style={{ padding: '16px', paddingTop: focusMode ? '24px' : '76px', marginLeft: focusMode ? 0 : undefined, width: focusMode ? '100%' : undefined, minHeight: '100dvh' }}>
        <div style={{ maxWidth: 720, margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: focusMode ? '1.2rem' : '1rem' }}>{focusMode ? 'ADHD-friendly focus session' : 'Study mode'}</h1>
            <p style={{ color: '#A29BCC', margin: '4px 0 0', fontSize: '0.82rem' }}>{focusMode ? 'A quieter study layout with a short timer. This is a focus aid, not treatment.' : 'One question at a time. You can pause or leave whenever you need.'}</p>
          </div>
          {focusMode ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span role="timer" aria-live="off" style={{ fontVariantNumeric: 'tabular-nums', color: '#93C5FD', fontWeight: 700 }}>{focusComplete ? 'Block complete' : `${focusTimerLabel} left`}</span>
              {!focusComplete && (focusPaused
                ? <button type="button" onClick={resumeFocusSession} className="btn btn-ghost btn-sm">Resume</button>
                : <button type="button" onClick={pauseFocusSession} className="btn btn-ghost btn-sm">Pause</button>)}
              <button type="button" onClick={endFocusSession} className="btn btn-ghost btn-sm">Exit focus</button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => startFocusSession(5)} className="btn btn-ghost btn-sm"><IconBrain size="1em" aria-hidden="true" /> ADHD-friendly focus · 5 min</button>
              <button type="button" onClick={() => startFocusSession(10)} className="btn btn-ghost btn-sm">Focus · 10 min</button>
            </div>
          )}
        </div>
        {focusComplete && (
          <div role="status" style={{ maxWidth: 720, margin: '0 auto 16px', padding: 14, borderRadius: 12, background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(96,165,250,0.35)', color: '#BFDBFE' }}>
            Focus block complete. Take a break, or start another short block when you’re ready.
            <button type="button" onClick={() => startFocusSession(5)} style={{ marginLeft: 12 }}>Start 5 min</button>
            <button type="button" onClick={endFocusSession} style={{ marginLeft: 8 }}>Exit focus</button>
          </div>
        )}
        {!focusMode && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Hearts count={hearts} max={5} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, background: 'rgba(253,203,110,0.1)', border: '1px solid rgba(253,203,110,0.2)' }}>
                <span style={{ fontSize: '1.1rem', animation: streak >= 3 ? 'pulse 1s infinite' : 'none' }}><IconFlame size="1em" aria-hidden="true" /></span>
                <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 800, color: '#FDCB6E', fontSize: '1.1rem' }}>{streak}</span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#FDCB6E', fontWeight: 700, fontSize: '0.9rem' }}><IconStar size="1em" aria-hidden="true" /> {xp} XP</span>
              <Link href="/qbank" style={{ padding: '8px 14px', borderRadius: 999, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#A29BCC', fontSize: '0.82rem', fontWeight: 600 }}>Exit</Link>
            </div>
          </div>
        )}

        <div style={{ maxWidth: 720, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <span style={{ color: '#A29BCC', fontSize: '0.85rem', flexShrink: 0, minWidth: 40 }}>{current + 1}/{questions.length}</span>
            <div style={{ flex: 1 }}><div className="progress-bar"><div className="progress-fill" style={{ width: `${(current / questions.length) * 100}%` }} /></div></div>
            {!focusMode && <span style={{ color: '#00D2A0', fontSize: '0.82rem', flexShrink: 0 }}><IconCheck size="1em" aria-hidden="true" />{score.correct} <IconX size="1em" aria-hidden="true" />{score.total - score.correct}</span>}
          </div>

          {!focusMode && <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 12, marginBottom: 16, WebkitOverflowScrolling: 'touch' }}>
            {questions.map((_, i) => (
              <div key={i} style={{
                width: 28, height: 28, borderRadius: 8, flexShrink: 0, fontSize: '0.75rem', fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: i === current ? '#6C5CE7' : i < current ? 'rgba(0,210,160,0.15)' : 'rgba(255,255,255,0.05)',
                border: i === current ? '2px solid #8B7CF6' : '1.5px solid rgba(255,255,255,0.1)',
                color: i === current ? 'white' : i < current ? '#00D2A0' : '#6B6490'
              }}>{i + 1}</div>
            ))}
          </div>}

          <div className="card" style={{ marginBottom: 16, padding: 20, background: focusMode ? '#0B1A2B' : undefined }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <span className="badge badge-primary">{source === 'curated' ? `${curatedSubject} QBank` : source === 'general' ? `${topicFilter || exam?.toUpperCase() || 'General'}` : 'My Materials'}</span>
              {q.topic && source !== 'curated' && <span className="badge" style={{ background: 'rgba(139,124,246,0.12)', color: '#B7ACE8', border: '1px solid rgba(139,124,246,0.25)' }}>{q.topic}</span>}
              {q.difficulty && <span className={`badge ${q.difficulty === 'hard' ? 'badge-error' : q.difficulty === 'easy' ? 'badge-success' : 'badge-warning'}`}>{q.difficulty.toUpperCase()}</span>}
              {!focusMode && streakBonus && <span className="badge" style={{ background: 'rgba(253,203,110,0.15)', color: '#FDCB6E', border: '1px solid rgba(253,203,110,0.3)' }}><IconFlame size="1em" aria-hidden="true" /> BONUS</span>}
            </div>
            <p style={{ fontSize: '0.95rem', lineHeight: 1.8, color: focusMode ? '#E6F0FF' : '#E0DFF8', marginBottom: 14 }}>{q.question_stem || q.vignette || q.question}</p>
            {q.lead_in && <p style={{ fontWeight: 600, color: focusMode ? '#F8FAFC' : '#F8F7FF', fontSize: '0.95rem' }}>{q.lead_in}</p>}
            {source === 'curated' && <p style={{ color: '#A29BCC', fontSize: '0.78rem', margin: 0 }}>{q.source}{q.source_page ? ` · source page ${q.source_page}` : ''}</p>}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            {opts?.map((opt, i) => {
              let cls = 'option-btn'
              if (answered) {
                if (opt.is_correct) cls += ' correct'
                else if (selected === opt.id) cls += ' incorrect'
              } else if (selected === opt.id) cls += ' selected'
              return (
                <button key={opt.id} className={cls} onClick={() => handleSelect(opt)} disabled={answered || focusComplete} style={{ padding: '14px 16px', minHeight: 52, background: focusMode && !answered ? (selected === opt.id ? 'rgba(59,130,246,0.2)' : '#0B1A2B') : undefined, color: focusMode ? '#E6F0FF' : undefined }}>
                  <span className="option-label">{String.fromCharCode(65 + i)}</span>
                  <span style={{ flex: 1 }}>{opt.text}</span>
                  {answered && opt.is_correct && <span style={{ color: '#00D2A0', fontSize: '1.1rem' }}><IconCheck size="1em" aria-hidden="true" /></span>}
                  {answered && selected === opt.id && !opt.is_correct && <span style={{ color: '#FF6B6B', fontSize: '1.1rem' }}><IconX size="1em" aria-hidden="true" /></span>}
                </button>
              )
            })}
          </div>

          {answered && (
            <div className="animate-fade-up card" style={{ marginBottom: 16, padding: 20, borderColor: 'rgba(108,92,231,0.4)' }}>
              <div style={{ fontWeight: 700, marginBottom: 8, color: opts?.find(o => o.id === selected)?.is_correct ? '#00D2A0' : '#FF6B6B', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '1.2rem' }}>{opts?.find(o => o.id === selected)?.is_correct ? <IconCircleCheck size="1em" aria-hidden="true" /> : <IconCircleX size="1em" aria-hidden="true" />}</span>
                {opts?.find(o => o.id === selected)?.is_correct ? 'Correct!' : 'Incorrect'}
              </div>
              <p style={{ color: '#A29BCC', fontSize: '0.88rem', lineHeight: 1.7 }}>{q.explanation_brief || q.explanation}</p>
            </div>
          )}

          {answered && (
            <button className="btn btn-primary" style={{ width: '100%', padding: '16px' }} onClick={next} disabled={focusComplete}>
              {current + 1 >= questions.length ? 'See Results →' : 'Next Question →'}
            </button>
          )}
        </div>
      </main>
      {!focusMode && celebration && <Celebration type={celebration} onComplete={() => setCelebration(null)} />}
      {!focusMode && toast && <NotificationToast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  )
}

function QBankSelector() {
  return (
    <div style={{ display: 'flex' }}>
      <Sidebar />
      <main className="main-content" style={{ padding: '16px', paddingTop: '76px' }}>
        <div style={{ maxWidth: 600, margin: '0 auto', textAlign: 'center' }}>
          <h1 style={{ fontSize: '2rem', marginBottom: 8, fontFamily: "'Space Grotesk', sans-serif" }}><IconTarget size="1em" aria-hidden="true" /> Choose Your QBank</h1>
          <p style={{ color: '#A29BCC', marginBottom: 32 }}>Select a question bank source to start drilling</p>

          <div style={{ display: 'grid', gap: 16, textAlign: 'left' }}>
            <Link href="/qbank?source=general&exam=usmle" style={{ textDecoration: 'none' }}>
              <div className="card" style={{ padding: 24, cursor: 'pointer', border: '2px solid #6C5CE733' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, #6C5CE7, #8B7CF6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem' }}><IconFlag size="1em" aria-hidden="true" /></div>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.2rem', color: '#F8F7FF' }}>USMLE QBank</h3>
                    <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.9rem' }}>USMLE Step 1 & 2 high-yield questions</p>
                  </div>
                </div>
              </div>
            </Link>

            <Link href="/qbank?source=general&exam=plab" style={{ textDecoration: 'none' }}>
              <div className="card" style={{ padding: 24, cursor: 'pointer', border: '2px solid #6C5CE733' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, #6C5CE7, #8B7CF6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem' }}><IconFlag size="1em" aria-hidden="true" /></div>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.2rem', color: '#F8F7FF' }}>PLAB QBank</h3>
                    <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.9rem' }}>PLAB 1 & 2 questions</p>
                  </div>
                </div>
              </div>
            </Link>

            <Link href="/qbank?source=general&exam=neet" style={{ textDecoration: 'none' }}>
              <div className="card" style={{ padding: 24, cursor: 'pointer', border: '2px solid #6C5CE733' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, #6C5CE7, #8B7CF6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem' }}><IconFlag size="1em" aria-hidden="true" /></div>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.2rem', color: '#F8F7FF' }}>NEET PG QBank</h3>
                    <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.9rem' }}>NEET PG questions</p>
                  </div>
                </div>
              </div>
            </Link>

            <Link href="/qbank?source=materials" style={{ textDecoration: 'none' }}>
              <div className="card" style={{ padding: 24, cursor: 'pointer', border: '2px solid rgba(13,148,136,0.3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, #0D9488, #1E40AF)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem' }}><IconFile size="1em" aria-hidden="true" /></div>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.2rem', color: '#F8F7FF' }}>My Materials</h3>
                    <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.9rem' }}>Generate questions from your uploaded study materials.</p>
                  </div>
                </div>
              </div>
            </Link>

          </div>
        </div>
      </main>
    </div>
  )
}

function MaterialDocsSelector({ documents }) {
  return (
    <div style={{ display: 'flex' }}>
      <Sidebar />
      <main className="main-content" style={{ padding: '16px', paddingTop: '76px' }}>
        <div style={{ maxWidth: 600, margin: '0 auto', textAlign: 'center' }}>
          <h1 style={{ fontSize: '2rem', marginBottom: 8, fontFamily: "'Space Grotesk', sans-serif" }}><IconFile size="1em" aria-hidden="true" /> Choose Study Questions</h1>
          <p style={{ color: '#A29BCC', marginBottom: 20 }}>Practice questions from one upload, or filter your private imports by exam, year, topic, or source.</p>
          <form action="/qbank" method="get" className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(135px,100%),1fr))', gap: 10, padding: 16, marginBottom: 20, textAlign: 'left' }}>
            <input type="hidden" name="source" value="materials" />
            <input className="input" name="exam" placeholder="Exam (e.g. NEET PG)" aria-label="Filter by exam" />
            <input className="input" name="year" inputMode="numeric" pattern="[0-9]{4}" placeholder="Year (e.g. 2024)" aria-label="Filter by year" />
            <input className="input" name="topic" placeholder="Topic" aria-label="Filter by topic" />
            <input className="input" name="question_source" placeholder="Source (for imports)" aria-label="Filter by question source" />
            <button type="submit" className="btn btn-primary" style={{ gridColumn: '1 / -1' }}>Practice matching questions</button>
          </form>

          {documents.length === 0 ? (
            <div className="card" style={{ padding: 32, textAlign: 'center' }}>
              <div style={{ fontSize: '3rem', marginBottom: 16 }}><IconInbox size="1em" aria-hidden="true" /></div>
              <h3 style={{ marginBottom: 8 }}>No documents uploaded</h3>
              <p style={{ color: '#A29BCC', marginBottom: 24 }}>Upload readable notes or import a CSV with the original answer key.</p>
              <Link href="/upload" className="btn btn-primary"><IconUpload size="1em" aria-hidden="true" /> Upload Material</Link>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12, textAlign: 'left' }}>
              {documents.map(doc => (
                <Link key={doc.id} href={`/qbank?source=materials&doc=${doc.id}`} style={{ textDecoration: 'none' }}>
                  <div className="card" style={{ padding: 20, cursor: 'pointer', transition: 'all 0.2s', border: '2px solid transparent' }}
                    onMouseOver={e => e.currentTarget.style.borderColor = '#00D2A0'}
                    onMouseOut={e => e.currentTarget.style.borderColor = 'transparent'}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(0,210,160,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem' }}><IconFile size="1em" aria-hidden="true" /></div>
                      <div>
                      <h4 style={{ margin: '0 0 4px', fontSize: '1rem', color: '#F8F7FF' }}>{doc.title}</h4>
                      <p style={{ margin: 0, color: '#A29BCC', fontSize: '0.8rem' }}>{doc.subject} · {doc.generated_assets?.questions || 0} questions · {doc.status}</p>
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
          
          <div style={{ marginTop: 24 }}>
            <Link href="/qbank" style={{ color: '#A29BCC', fontSize: '0.9rem' }}>← Choose different source</Link>
          </div>
        </div>
      </main>
    </div>
  )
}

export default function QBankPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100dvh', background: '#0F0A1A', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#A29BCC' }}>Loading...</div>}>
      <QBankContent />
    </Suspense>
  )
}
