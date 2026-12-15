'use client'
import { keepStreak } from '@/lib/study/keep-streak'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, X } from 'lucide-react'
import CountUp from '@/components/CountUp'
import { hapticImpact, hapticNotify } from '@/lib/native/haptics'
import { createClient } from '@/lib/supabase/client'

const EXAMS = ['FMGE', 'NEET-PG', 'USMLE', 'Other']
const SUBJECTS = ['Anatomy', 'Physiology', 'Biochemistry', 'Pathology', 'Microbiology', 'Pharmacology', 'Forensic Medicine', 'PSM', 'ENT', 'Ophthalmology', 'Medicine', 'Surgery', 'OBG', 'Pediatrics', 'Orthopaedics', 'Psychiatry', 'Dermatology', 'Radiology', 'Anaesthesia']
const IN_BANK = ['ENT', 'Microbiology', 'Pathology']

export default function OnboardingPage() {
  const router = useRouter()
  const [step, setStep] = useState('exam') // exam | date | subject | drill | done
  const [exam, setExam] = useState('FMGE')
  const [examDate, setExamDate] = useState('')
  const [subject, setSubject] = useState('')
  const [error, setError] = useState('')
  const [questions, setQuestions] = useState(null)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState(null)
  const [result, setResult] = useState(null)
  const [score, setScore] = useState(0)
  const shownAt = useRef(0)
  const questionsRequest = useRef(null)

  useEffect(() => { shownAt.current = Date.now() }, [index, questions])

  async function saveProfile(weakSubject) {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/login'); return }
    const { error: saveError } = await supabase.from('profiles').update({
      exam_target: exam,
      exam_date: examDate || null,
      onboarding_complete: true,
    }).eq('id', user.id)
    if (saveError) console.error('[Onboarding] profile not saved:', saveError.message)
    await supabase.auth.updateUser({ data: { weak_subject: weakSubject } })
  }

  async function loadQuestions(weakSubject) {
    setError('')
    try {
      questionsRequest.current = fetch(`/api/fmge/sample?subject=${encodeURIComponent(weakSubject)}`, { cache: 'no-store' })
      const response = await questionsRequest.current
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setQuestions(data.questions)
    } catch {
      setError("The questions didn't load. Check your internet and try again.")
    }
  }

  function chooseSubject(name) {
    hapticImpact('light')
    setSubject(name)
    setStep('drill')
    loadQuestions(name)
    saveProfile(name) // in the background: the drill never waits for it
  }

  async function answer(optionId) {
    if (selected) return
    hapticImpact('light')
    setSelected(optionId) // show the tap at once; the verdict follows
    setError('')
    try {
      const response = await fetch('/api/fmge/sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: questions[index].id, selected: optionId, time_taken_ms: Date.now() - shownAt.current }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setResult(data)
      hapticNotify(data.is_correct ? 'success' : 'error')
      if (data.is_correct) {
        setScore((value) => value + 1)
        if (score === 0) keepStreak()
      }
    } catch {
      setSelected(null)
      setError("That answer didn't go through. Tap it again.")
    }
  }

  function next() {
    setSelected(null)
    setResult(null)
    if (index + 1 >= questions.length) setStep('done')
    else setIndex(index + 1)
  }

  const question = questions?.[index]

  return (
    <div style={{ minHeight: '100dvh', background: '#050510', color: '#F0EEFF', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <main style={{ width: '100%', maxWidth: 560 }}>
        {step === 'exam' && (
          <>
            <h1 style={title}>Which exam are you preparing for?</h1>
            <div style={list}>
              {EXAMS.map((name) => (
                <button key={name} className={`option-btn${exam === name ? ' selected' : ''}`} onClick={() => { hapticImpact('light'); setExam(name) }} aria-pressed={exam === name}>{name}</button>
              ))}
            </div>
            <button className="btn btn-primary" style={wide} onClick={() => setStep('date')}>Continue</button>
          </>
        )}

        {step === 'date' && (
          <>
            <h1 style={title}>When is your exam?</h1>
            <label className="input-label" htmlFor="exam-date">Exam date</label>
            <input id="exam-date" className="input" type="date" value={examDate} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setExamDate(event.target.value)} style={{ marginBottom: 24 }} />
            <button className="btn btn-primary" style={wide} onClick={() => setStep('subject')}>{examDate ? 'Continue' : "I don't know yet"}</button>
          </>
        )}

        {step === 'subject' && (
          <>
            <h1 style={title}>Which subject worries you most?</h1>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {SUBJECTS.map((name) => (
                <button key={name} className="option-btn" onClick={() => chooseSubject(name)}>{name}</button>
              ))}
            </div>
          </>
        )}

        {step === 'drill' && (
          <>
            <p style={{ color: '#A29BCC', fontSize: '0.85rem', marginBottom: 8 }}>
              {question ? `Question ${index + 1} of ${questions.length} · FMGE previous-year, ${question.subject}` : 'Getting your five questions'}
            </p>
            {!IN_BANK.includes(subject) && <p style={{ color: '#A29BCC', fontSize: '0.82rem', marginBottom: 12 }}>{subject} isn&apos;t in the bank yet, so this is a mix of ENT, Microbiology and Pathology.</p>}
            {!question && !error && <div aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: i ? 52 : 90, marginBottom: 10 }} />)}</div>}
            {question && (
              <>
                <p role="heading" aria-level={1} style={{ fontSize: '1.05rem', fontWeight: 600, lineHeight: 1.55, marginBottom: 18 }}>{question.question}</p>
                <div style={list}>
                  {question.options.map((option) => {
                    const right = result && option.id === result.correct
                    const wrong = result && option.id === selected && !right
                    return (
                      <button key={option.id} disabled={!!selected} onClick={() => answer(option.id)} className={`option-btn${right ? ' correct animate-pop-in' : wrong ? ' incorrect animate-shake' : selected === option.id ? ' selected' : ''}`}>
                        <span className="option-label">{option.id.toUpperCase()}</span>
                        <span style={{ flex: 1 }}>{option.text}</span>
                        {right && <Check size={18} aria-label="Correct answer" />}
                        {wrong && <X size={18} aria-label="Your answer, wrong" />}
                      </button>
                    )
                  })}
                </div>
                {result && (
                  <div role="status" style={{ marginBottom: 16 }}>
                    <strong style={{ color: result.is_correct ? '#00D2A0' : '#FF6B6B' }}>{result.is_correct ? 'Correct.' : 'Not quite.'}</strong>
                    <p style={{ color: '#A29BCC', fontSize: '0.88rem', lineHeight: 1.6 }}>{result.explanation}</p>
                  </div>
                )}
                {result && <button className="btn btn-primary" style={wide} onClick={next}>{index + 1 >= questions.length ? 'See your score' : 'Next question'}</button>}
              </>
            )}
            {error && <p role="alert" style={{ color: '#FCA5A5', marginTop: 12 }}>{error}</p>}
            {error && !question && <button className="btn btn-ghost" style={wide} onClick={() => loadQuestions(subject)}>Try again</button>}
            <button className="btn btn-ghost btn-sm" style={{ marginTop: 16 }} onClick={() => { window.location.href = '/dashboard' }}>Skip to dashboard</button>
          </>
        )}

        {step === 'done' && (
          <div style={{ textAlign: 'center' }}>
            <h1 style={title}><CountUp value={score} /> of {questions.length} correct</h1>
            <p style={{ color: '#A29BCC', marginBottom: 24 }}>Next, try the timed mock: one minute a question, the same pace as the real exam.</p>
            <button className="btn btn-primary" style={wide} onClick={() => { window.location.href = '/fmge/mock' }}>Start the timed mock</button>
            <button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={() => { window.location.href = '/dashboard' }}>Go to dashboard</button>
          </div>
        )}
      </main>
    </div>
  )
}

const title = { fontSize: '1.6rem', fontWeight: 800, marginBottom: 24, lineHeight: 1.3 }
const list = { display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }
const wide = { width: '100%', padding: 15 }
