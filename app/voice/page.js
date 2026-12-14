'use client'
import { GraduationCap as IconGraduationCap, Layers as IconLayers, MessageCircle as IconMessageCircle, Mic as IconMic, Square as IconSquare, Target as IconTarget } from 'lucide-react'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/layout/Sidebar'
import MascotVoice from '@/components/voice/MascotVoice'
import { hapticImpact, hapticNotify } from '@/lib/native/haptics'
import { VOICE_GREETING } from '@/lib/ai/prompts'
import {
  isSTTSupported, isTTSSupported, speak, cancelSpeech, createRecognizer, splitSentences, cleanForSpeech,
} from '@/lib/voice/speech'

const MODES = [
  { id: 'weak_spots', icon: IconTarget, label: 'Weak spots only', desc: 'Drilly quizzes what you get wrong' },
  { id: 'due_cards', icon: IconLayers, label: 'Due flashcards', desc: 'Talk through cards that are due' },
  { id: 'free_talk', icon: IconMessageCircle, label: 'Free talk', desc: 'Ask anything out loud' },
]

// Mirror the server's input rules so transcripts with punctuation do not bounce.
function normalizeForApi(text) {
  return text.replace(/[<>'";&|`$]/g, '').replace(/\s+/g, ' ').trim()
}

export default function VoicePage() {
  const [phase, setPhase] = useState('setup') // setup | live | summary
  const [mode, setMode] = useState('weak_spots')
  const [weakSpots, setWeakSpots] = useState(null)
  const [loadingSpots, setLoadingSpots] = useState(true)
  const [sessionId, setSessionId] = useState(null)
  const [avatarState, setAvatarState] = useState('idle') // idle | listening | speaking | thinking
  const [caption, setCaption] = useState('')
  const [interim, setInterim] = useState('')
  const [listening, setListening] = useState(false)
  const [turns, setTurns] = useState(0)
  const [dueCards, setDueCards] = useState([])
  const [cardIndex, setCardIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [summary, setSummary] = useState(null)
  const [sttSupported, setSttSupported] = useState(true)
  const [ttsSupported, setTtsSupported] = useState(true)
  const [degraded, setDegraded] = useState(false)

  const convIdRef = useRef(null)
  const recognizerRef = useRef(null)
  const listeningRef = useRef(false)
  const cancelSpeechRef = useRef(null)
  const keepListeningRef = useRef(false)
  const historyRef = useRef([])
  const busyRef = useRef(false)

  useEffect(() => {
    setSttSupported(isSTTSupported())
    setTtsSupported(isTTSSupported())
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch('/api/weak-spots', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (!cancelled && data) setWeakSpots(data) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingSpots(false) })
    return () => { cancelled = true }
  }, [])

  const stopListening = useCallback(() => {
    keepListeningRef.current = false
    listeningRef.current = false
    setListening(false)
    setInterim('')
    recognizerRef.current?.stop()
    recognizerRef.current = null
  }, [])

  useEffect(() => () => {
    keepListeningRef.current = false
    cancelSpeechRef.current?.()
    recognizerRef.current?.abort()
    cancelSpeech()
  }, [])

  // A plain function (not memoised): it reads live refs and is recreated per
  // render, which is cheaper than threading handleUtterance through a dep list.
  function startListening() {
    if (!isSTTSupported()) return
    recognizerRef.current?.abort()
    const recognizer = createRecognizer({
      onInterim: (text) => setInterim(text),
      onFinal: (text) => {
        setInterim('')
        if (text) handleUtterance(text)
      },
      onError: (code) => {
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          keepListeningRef.current = false
          setListening(false)
          setSttSupported(false)
          setError('Microphone permission was blocked. You can type your answer instead.')
        }
      },
      onEnd: () => {
        // Auto-restart while the student keeps the mic open.
        if (keepListeningRef.current && !busyRef.current) {
          try { recognizerRef.current?.start() } catch {}
        } else if (!keepListeningRef.current) {
          setListening(false)
          setInterim('')
          setAvatarState((s) => (s === 'listening' ? 'idle' : s))
        }
      },
    })
    if (!recognizer) return
    recognizerRef.current = recognizer
    keepListeningRef.current = true
    listeningRef.current = true
    setListening(true)
    setAvatarState('listening')
    setError('')
    // Barge-in: stop Drilly talking when the student starts speaking.
    cancelSpeechRef.current?.()
    recognizer.start()
  }

  function toggleMic() {
    hapticImpact('light')
    if (listening) {
      stopListening()
      if (avatarState === 'listening') setAvatarState('idle')
    } else {
      startListening()
    }
  }

  async function handleUtterance(raw) {
    const message = normalizeForApi(raw)
    if (!message || busyRef.current) return
    busyRef.current = true
    stopListening()
    setAvatarState('thinking')
    setCaption(message)
    setError('')

    // Show the student's words immediately, then stream Drilly's reply.
    historyRef.current = [...historyRef.current, { role: 'user', content: message }]

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          conversation_id: convIdRef.current,
          mode: 'voice',
          voice_session_id: sessionId,
          // In due-card mode the server looks this card up for the learner and
          // puts its front/back in the prompt; no card text is trusted here.
          card_id: mode === 'due_cards' ? dueCards[cardIndex]?.id : undefined,
        }),
      })

      if (!convIdRef.current) {
        const cid = res.headers.get('X-Conversation-Id')
        if (cid) convIdRef.current = cid
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Drilly could not reply just now.')
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let full = ''
      let spokenIndex = 0

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const payload = line.slice(6).trim()
          if (payload === '[DONE]') break
          try {
            const { text } = JSON.parse(payload)
            if (!text) continue
            full += text
            // Speak completed sentences as they stream in.
            const sentences = splitSentences(cleanForSpeech(full))
            if (sentences.length > spokenIndex) {
              const toSay = sentences.slice(spokenIndex).join(' ')
              spokenIndex = sentences.length
              cancelSpeechRef.current?.()
              setAvatarState('speaking')
              const cancel = speak(toSay, { onState: (s) => { if (s === 'done') setAvatarState('idle') } })
              cancelSpeechRef.current = cancel
            }
          } catch {}
        }
      }

      const finalText = cleanForSpeech(full).trim()
      if (finalText) {
        setCaption(finalText)
        historyRef.current = [...historyRef.current, { role: 'assistant', content: finalText }]
        if (spokenIndex === 0) {
          setAvatarState('speaking')
          cancelSpeechRef.current = speak(finalText, { onState: (s) => { if (s === 'done') setAvatarState('idle') } })
        }
      }
      setTurns((t) => t + 1)
      hapticImpact('light')

      // Hands-free due-card flow: after Drilly confirms, read the next card.
      if (mode === 'due_cards' && dueCards.length) {
        const next = cardIndex + 1
        setCardIndex(next)
        if (next < dueCards.length) {
          const nextPrompt = `Next card. ${dueCards[next].front}`
          setCaption(nextPrompt)
          cancelSpeechRef.current?.()
          cancelSpeechRef.current = speak(nextPrompt, { onState: (s) => { if (s === 'done') setAvatarState('idle') } })
        }
      }
    } catch (e) {
      setError(e.message || 'Something went wrong. Try again.')
      setAvatarState('idle')
      hapticNotify('error')
    }

    busyRef.current = false
    if (keepListeningRef.current) startListening()
  }

  async function startSession() {
    setError('')
    setPhase('live')
    setTurns(0)
    setCaption('')
    historyRef.current = []
    stopListening()

    // The topics and due cards are decided server-side from real history; the
    // request only says which mode the learner picked.
    let cards = []
    let topicCount = 0
    try {
      const res = await fetch('/api/voice/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      })
      const data = await res.json().catch(() => ({}))
      if (data.session_id) setSessionId(data.session_id)
      if (data.degraded) setDegraded(true)
      if (Array.isArray(data.due_cards)) cards = data.due_cards
      if (Array.isArray(data.topics)) topicCount = data.topics.length
    } catch {
      // Session rows are bookkeeping only — voice still works without one.
    }
    setDueCards(cards)
    setCardIndex(0)

    let greeting
    if (mode === 'due_cards') {
      greeting = cards.length
        ? `You have ${cards.length} ${cards.length === 1 ? 'card' : 'cards'} due. First card. ${cards[0].front}`
        : 'You have no cards due right now. Let us talk through a weak spot instead. Educational only, so check anything important against your trusted sources.'
    } else if (mode === 'free_talk') {
      greeting = 'Hi, I am Drilly. Ask me anything out loud, and I will keep answers short. Educational only, so check anything important against your trusted sources.'
    } else if (topicCount) {
      greeting = VOICE_GREETING(weakSpots)
    } else {
      greeting = 'I have not got enough graded history to pick a weak spot yet. Ask me anything out loud, or do a few questions first. Educational only, so check anything important against your trusted sources.'
    }
    setCaption(greeting)
    setAvatarState('speaking')
    cancelSpeechRef.current = speak(greeting, { onState: (s) => { if (s === 'done') setAvatarState('idle') } })
    hapticImpact('medium')
  }

  async function endSession() {
    stopListening()
    cancelSpeechRef.current?.()
    cancelSpeech()

    const weak = weakSpots?.weak || []
    const lines = []
    lines.push(`You worked on ${turns} spoken ${turns === 1 ? 'exchange' : 'exchanges'} with Drilly.`)
    if (weak.length) {
      lines.push(`Your focus areas remain ${weak.slice(0, 3).map((w) => w.topic).join(', ')}.`)
    } else {
      lines.push('Keep drilling so Drilly can find your weak spots.')
    }
    if (dueCards.length) {
      lines.push(`You went through ${Math.min(cardIndex + (turns > 0 ? 1 : 0), dueCards.length)} of ${dueCards.length} due cards.`)
    }
    lines.push('Educational only — check anything important against your trusted sources.')
    const text = lines.join(' ')

    setSummary(text)
    setPhase('summary')
    cancelSpeechRef.current = speak(text)
    hapticNotify('success')

    if (sessionId) {
      fetch('/api/voice/session', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, summary: text, turn_count: turns }),
      }).catch(() => {})
    }
  }

  function submitTyped() {
    const value = normalizeForApi(typed)
    if (!value) return
    setTyped('')
    handleUtterance(value)
  }

  const weak = weakSpots?.weak || []
  const strengths = weakSpots?.strengths || []

  return (
    <div style={{ display: 'flex', minHeight: '100dvh' }}>
      <Sidebar />
      <main className="main-content" style={{ padding: '16px', paddingTop: 76, width: '100%' }}>
        <div style={{ maxWidth: 640, margin: '0 auto' }}>

          {phase === 'setup' && (
            <>
              <div style={{ textAlign: 'center', marginBottom: 24 }}>
                <h1 style={{ fontSize: '1.9rem', fontFamily: "'Space Grotesk', sans-serif", marginBottom: 8 }}>
                  Talk to Drilly
                </h1>
                <p style={{ color: '#A29BCC', fontSize: '0.95rem', lineHeight: 1.6 }}>
                  Too tired to read? Let Drilly speak, and answer out loud. Hands free, one thumb.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { setMode(m.id); hapticImpact('light') }}
                    aria-pressed={mode === m.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left',
                      padding: '14px 16px', borderRadius: 14, cursor: 'pointer',
                      background: mode === m.id ? 'rgba(108,92,231,0.14)' : 'rgba(255,255,255,0.03)',
                      border: `1.5px solid ${mode === m.id ? 'rgba(139,124,246,0.6)' : 'rgba(255,255,255,0.08)'}`,
                      color: 'inherit', minHeight: 60,
                    }}
                  >
                    <span style={{ fontSize: '1.5rem' }}><m.icon size="1em" aria-hidden="true" /></span>
                    <span>
                      <span style={{ display: 'block', fontWeight: 700, fontSize: '0.95rem' }}>{m.label}</span>
                      <span style={{ display: 'block', color: '#A29BCC', fontSize: '0.8rem' }}>{m.desc}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="card" style={{ padding: 16, marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <strong style={{ fontSize: '0.9rem' }}>Your weak spots</strong>
                  <span style={{ color: '#6B6490', fontSize: '0.75rem' }}>
                    {weakSpots?.dueCards ? `${weakSpots.dueCards} cards due` : 'no cards due'}
                  </span>
                </div>
                {loadingSpots ? (
                  <p style={{ color: '#A29BCC', fontSize: '0.85rem', margin: 0 }}>Checking your practice history…</p>
                ) : weak.length ? (
                  <ul style={{ margin: 0, paddingLeft: 18, color: '#E0DFF8', fontSize: '0.87rem', lineHeight: 1.7 }}>
                    {weak.map((w) => (
                      <li key={`${w.subject}-${w.topic}-${w.exam || ''}`}>
                        {w.topic} <span style={{ color: '#A29BCC' }}>· {w.subject} · {w.accuracy}% over {w.attempts} Qs</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ color: '#A29BCC', fontSize: '0.85rem', margin: 0, lineHeight: 1.6 }}>
                    {weakSpots?.coldStart
                      ? 'Not enough history yet — Drilly will start with due flashcards and free talk.'
                      : 'No weak spots found yet. Keep answering questions and Drilly will find them.'}
                  </p>
                )}
                {strengths.length > 0 && (
                  <p style={{ color: '#00D2A0', fontSize: '0.8rem', margin: '10px 0 0' }}>
                    Strong: {strengths.map((s) => s.topic).join(', ')}
                  </p>
                )}
              </div>

              {mode === 'due_cards' && (weakSpots?.dueCardItems?.length > 0) && (
                <div className="card" style={{ padding: 16, marginBottom: 20 }}>
                  <strong style={{ fontSize: '0.9rem', display: 'block', marginBottom: 8 }}>Due right now</strong>
                  <ul style={{ margin: 0, paddingLeft: 18, color: '#E0DFF8', fontSize: '0.85rem', lineHeight: 1.6 }}>
                    {weakSpots.dueCardItems.slice(0, 3).map((card, i) => (
                      <li key={card.id || i}>{card.front}</li>
                    ))}
                  </ul>
                  {weakSpots.dueCardItems.length > 3 && (
                    <p style={{ color: '#6B6490', fontSize: '0.75rem', margin: '8px 0 0' }}>
                      +{weakSpots.dueCardItems.length - 3} more
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={startSession}
                className="btn btn-primary"
                style={{ width: '100%', padding: 16, fontSize: '1rem' }}
              >
                <IconMic size="1em" aria-hidden="true" /> Start talking
              </button>
              <p style={{ color: '#6B6490', fontSize: '0.72rem', textAlign: 'center', marginTop: 12, lineHeight: 1.6 }}>
                Audio is transcribed in your browser — only the text is saved. Voice turns use your monthly tutor allowance.
              </p>
            </>
          )}

          {phase === 'live' && (
            <>
              <MascotVoice
                state={avatarState}
                caption={caption}
                interim={interim}
                listening={listening}
                sttSupported={sttSupported}
                ttsSupported={ttsSupported}
              />

              {error && (
                <p role="alert" style={{ color: '#FCA5A5', fontSize: '0.85rem', textAlign: 'center', margin: '12px 0 0' }}>
                  {error}
                </p>
              )}
              {degraded && (
                <p role="status" style={{ color: '#FDCB6E', fontSize: '0.78rem', textAlign: 'center', margin: '12px 0 0' }}>
                  Session history is unavailable, so this conversation will not be saved. Voice still works.
                </p>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 24 }}>
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-pressed={listening}
                  aria-label={listening ? 'Stop listening' : 'Start listening'}
                  style={{
                    width: 96, height: 96, borderRadius: '50%', cursor: 'pointer',
                    border: `3px solid ${listening ? '#00D2A0' : 'rgba(139,124,246,0.6)'}`,
                    background: listening ? 'rgba(0,210,160,0.18)' : 'rgba(108,92,231,0.18)',
                    color: '#F8F7FF', fontSize: '2.1rem',
                    boxShadow: listening ? '0 0 40px rgba(0,210,160,0.35)' : '0 0 30px rgba(108,92,231,0.25)',
                    transition: 'all 0.2s',
                  }}
                >
                  {listening ? <IconSquare size="1em" aria-hidden="true" /> : <IconMic size="1em" aria-hidden="true" />}
                </button>
              </div>
              <p style={{ textAlign: 'center', color: '#A29BCC', fontSize: '0.82rem', marginTop: 10 }}>
                {listening ? 'Listening — tap to stop' : 'Tap the mic and answer out loud'}
              </p>

              <form
                onSubmit={(e) => { e.preventDefault(); submitTyped() }}
                style={{ display: 'flex', gap: 10, marginTop: 20 }}
              >
                <input
                  className="input"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={sttSupported ? 'Or type your answer…' : 'Type your answer…'}
                  maxLength={500}
                  aria-label="Type your answer"
                  style={{ flex: 1, minHeight: 48 }}
                />
                <button type="submit" className="btn btn-primary" disabled={!typed.trim()}>
                  Send
                </button>
              </form>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, gap: 12, flexWrap: 'wrap' }}>
                <span style={{ color: '#6B6490', fontSize: '0.78rem' }}>
                  {turns} {turns === 1 ? 'exchange' : 'exchanges'} · {MODES.find((m) => m.id === mode)?.label}
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={endSession}>
                  End session
                </button>
              </div>
              <p style={{ color: '#6B6490', fontSize: '0.72rem', textAlign: 'center', marginTop: 16 }}>
                Educational only — not for clinical decisions. Check AI answers against trusted sources.
              </p>
            </>
          )}

          {phase === 'summary' && (
            <div className="card animate-fade-up" style={{ padding: 28, textAlign: 'center' }}>
              <div style={{ fontSize: '3rem', marginBottom: 12 }}><IconGraduationCap size="1em" aria-hidden="true" /></div>
              <h2 style={{ marginBottom: 12, fontFamily: "'Space Grotesk', sans-serif" }}>Session complete</h2>
              <p style={{ color: '#E0DFF8', lineHeight: 1.8, fontSize: '0.95rem', marginBottom: 20 }}>
                {summary}
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => { setPhase('setup'); setSummary(null); setSessionId(null) }}>
                  Talk again
                </button>
                <Link href="/dashboard" className="btn btn-ghost">Dashboard</Link>
                <Link href="/qbank" className="btn btn-ghost">QBank drill</Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
