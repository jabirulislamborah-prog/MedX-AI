'use client'
import { User as IconUser, Zap as IconZap } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import Sidebar from '@/components/layout/Sidebar'
import { formatClock, useSprintTimer } from '@/components/coach/useSprintTimer'
import { SPRINT_PRESETS } from '@/lib/coach/sprint'

function TutorContent() {
  const searchParams = useSearchParams()
  const documentId = searchParams.get('doc')

  const [messages, setMessages] = useState([
    { role:'assistant', content:"Hi, I'm Drilly — your study coach. \n\nAsk me what to study first, or tell me how many minutes you have and I'll pick the single highest-value thing to do." }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [messageLimit, setMessageLimit] = useState(2000)
  const [convId, setConvId] = useState(null)
  const [sprintMode, setSprintMode] = useState(false)

  // Coach snapshot: ranked weak spots + the one thing to study next.
  const [coach, setCoach] = useState(null)
  const [coachLoading, setCoachLoading] = useState(true)
  const [coachError, setCoachError] = useState('')

  // Sprint planner + its countdown.
  const [plan, setPlan] = useState(null)
  const [planLoading, setPlanLoading] = useState(false)
  const [planError, setPlanError] = useState('')
  const [customMinutes, setCustomMinutes] = useState('')
  const sprintTimer = useSprintTimer()

  const bottomRef = useRef()
  const textareaRef = useRef()

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior:'smooth' }) }, [messages])

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px'
    }
  }, [input])

  useEffect(() => {
    let cancelled = false
    fetch('/api/coach', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('coach'))))
      .then((data) => { if (!cancelled) setCoach(data) })
      .catch(() => { if (!cancelled) setCoachError('Drilly could not load your practice history just now.') })
      .finally(() => { if (!cancelled) setCoachLoading(false) })
    return () => { cancelled = true }
  }, [])

  async function planSprint(minutes) {
    const value = Number(minutes)
    if (!Number.isInteger(value) || value < 1 || value > 120) {
      setPlanError('Choose between 1 and 120 minutes.')
      return
    }
    setPlanLoading(true)
    setPlanError('')
    sprintTimer.stop()
    try {
      const response = await fetch('/api/coach/sprint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes: value }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not plan that sprint.')
      setPlan(data.plan)
      setCustomMinutes('')
    } catch (error) {
      setPlanError(error.message || 'Could not plan that sprint.')
    } finally {
      setPlanLoading(false)
    }
  }


  async function send() {
    if (!input.trim() || loading) return
    const userMsg = input.trim()
    setInput('')
    setMessages(m=>[...m, { role:'user', content:userMsg }])
    setLoading(true)

    try {
      const res = await fetch('/api/chat', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({
          message:userMsg,
          conversation_id:convId,
          document_id:documentId,
          mode: sprintMode ? 'sprint' : 'coach',
        })
      })
      setMessageLimit(Number(res.headers.get('X-Tutor-Message-Limit')) || messageLimit)

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to connect to AI')
      }

      if (!convId) {
        const cid = res.headers.get('X-Conversation-Id')
        if (cid) setConvId(cid)
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let assistantMsg = ''
      setMessages(m=>[...m, { role:'assistant', content:'' }])

      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.substring(6).trim()
            if (data === '[DONE]') break
            try {
              const { text: chunk } = JSON.parse(data)
              assistantMsg += chunk
              setMessages(m=>[...m.slice(0,-1), { role:'assistant', content:assistantMsg }])
            } catch (err) {
              console.error('Failed to parse SSE chunk:', data, err)
            }
          }
        }
      }
    } catch (e) {
      console.error('Chat error:', e)
      setMessages(m=>[...m, { role:'assistant', content:e.message || 'I apologize, but I encountered an error processing your request. This could be due to rate limits or a temporary service issue. Please try again in a moment.' }])
    }
    setLoading(false)
  }

  const topics = (coach?.topics || []).filter((topic) => topic.attempts >= 3).slice(0, 4)
  const customIsValid = /^\d+$/.test(customMinutes) && Number(customMinutes) >= 1 && Number(customMinutes) <= 120
  const timer = sprintTimer.active ? { remaining: sprintTimer.remaining, paused: sprintTimer.paused } : null
  const timerRunning = timer && !timer.paused && timer.remaining > 0
  const timerDone = sprintTimer.done

  return (
    <div className="tutor-light" style={{display:'flex', height:'100dvh'}}>
      <Sidebar />
      <main className="main-content" style={{display:'flex', flexDirection:'column', height:'100dvh', padding:0, marginLeft:0}}>

        {/* Header */}
        <div style={{
          padding:'12px 24px', borderBottom:'1px solid #E5E7EB',
          display:'flex', alignItems:'center', gap:12, background:'#F9FAFB',
          position:'sticky', top:0, zIndex:10, flexWrap:'wrap'
        }}>
          <Image
            src="/mascots/master.png"
            alt="Drilly, your study coach"
            width={40}
            height={40}
            style={{ borderRadius:'50%', background:'#ECFDF5', flexShrink:0 }}
          />
          <div style={{ flex:1, minWidth:160 }}>
            <h1 style={{fontSize:'1rem', fontWeight:600, color:'#111827', margin:0}}>Drilly — Study Coach</h1>
            <p style={{color:'#6B7280', fontSize:'0.75rem', margin:0}}>
              Remembers your weak spots • Monthly reply caps: 20 Free, 300 Pro
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSprintMode((value) => !value)}
            aria-pressed={sprintMode}
            className="btn btn-ghost btn-sm"
            style={{
              borderColor: sprintMode ? 'rgba(0,210,160,0.6)' : undefined,
              color: sprintMode ? '#047857' : undefined,
              fontWeight: 700,
            }}
          >
            <IconZap size="1em" aria-hidden="true" /> Sprint mode: {sprintMode ? 'on' : 'off'}
          </button>
        </div>

        {/* Scroll area: coach panel first, then the conversation */}
        <div style={{
          flex:1, overflow:'auto', padding:'16px 24px',
          display:'flex', flexDirection:'column', gap:0,
          background:'white'
        }}>

          {/* ── Coach panel ── */}
          <section
            aria-label="Drilly's coaching panel"
            style={{
              borderRadius:16, padding:16, marginBottom:20,
              background:'linear-gradient(160deg, rgba(108,92,231,0.10), rgba(13,148,136,0.06))',
              border:'1px solid rgba(108,92,231,0.25)',
            }}
          >
            <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, flexWrap:'wrap'}}>
              <div>
                <div style={{fontSize:'0.7rem', letterSpacing:'0.08em', textTransform:'uppercase', color:'#6C5CE7', fontWeight:700}}>
                  Drilly&apos;s read on you
                </div>
                <div style={{fontWeight:700, fontSize:'1rem', color:'#111827', marginTop:2}}>What should I study first?</div>
              </div>
              {typeof coach?.accuracy7d === 'number' && (
                <span style={{padding:'4px 12px', borderRadius:999, background:'rgba(255,255,255,0.7)', border:'1px solid rgba(17,24,39,0.08)', fontSize:'0.75rem', color:'#4B5563', fontWeight:600}}>
                  Last 7 days: {coach.accuracy7d}% over {coach.attempts7d} answers
                </span>
              )}
            </div>

            {coachLoading && <p style={{color:'#6B7280', fontSize:'0.85rem', margin:'10px 0 0'}}>Checking your practice history…</p>}
            {coachError && <p role="alert" style={{color:'#B91C1C', fontSize:'0.85rem', margin:'10px 0 0'}}>{coachError}</p>}

            {coach?.nextAction && (
              <div style={{marginTop:12, padding:12, borderRadius:12, background:'rgba(255,255,255,0.85)', border:'1px solid rgba(0,210,160,0.35)'}}>
                <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, flexWrap:'wrap'}}>
                  <strong style={{fontSize:'0.95rem', color:'#047857'}}>{coach.nextAction.label}</strong>
                  <Link href={coach.nextAction.href} style={{fontSize:'0.82rem', fontWeight:700, color:'#0F766E', textDecoration:'none'}}>
                    Start now →
                  </Link>
                </div>
                <p style={{color:'#4B5563', fontSize:'0.85rem', margin:'6px 0 0', lineHeight:1.5}}>{coach.nextAction.detail}</p>
              </div>
            )}

            {!coachLoading && coach && topics.length === 0 && (
              <p style={{color:'#4B5563', fontSize:'0.85rem', margin:'10px 0 0', lineHeight:1.5}}>
                {coach.coldStart
                  ? 'Not enough scored questions yet. Answer a short QBank set and I will start tracking your weak spots.'
                  : 'No weak spots scored yet — keep answering questions and I will find them.'}
              </p>
            )}

            {topics.length > 0 && (
              <div style={{display:'grid', gap:10, marginTop:14}}>
                {topics.map((topic) => {
                  const mastery = topic.mastery ?? topic.accuracy
                  const colour = mastery < 60 ? '#DC2626' : mastery < 80 ? '#D97706' : '#059669'
                  return (
                    <div key={`${topic.subject}-${topic.topic}-${topic.exam || ''}`}>
                      <div style={{display:'flex', justifyContent:'space-between', gap:8, fontSize:'0.78rem', color:'#374151'}}>
                        <span style={{overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                          {topic.topic} <span style={{color:'#9CA3AF'}}>· {topic.subject} · {topic.attempts} Qs</span>
                        </span>
                        <strong style={{color:colour, flexShrink:0}}>{mastery}%</strong>
                      </div>
                      <div style={{height:6, borderRadius:999, background:'rgba(17,24,39,0.08)', marginTop:4}}>
                        <div style={{width:`${Math.max(2, Math.min(100, mastery))}%`, height:'100%', borderRadius:999, background:colour}} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Sprint mode: how long have you got? */}
            <div style={{marginTop:16, borderTop:'1px solid rgba(17,24,39,0.08)', paddingTop:14}}>
              <div style={{fontSize:'0.72rem', letterSpacing:'0.06em', textTransform:'uppercase', color:'#6C5CE7', fontWeight:700, marginBottom:8}}>
                Sprint — how long have you got?
              </div>
              <div style={{display:'flex', gap:8, flexWrap:'wrap', alignItems:'center'}}>
                {SPRINT_PRESETS.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => planSprint(minutes)}
                    aria-pressed={plan?.minutes === minutes}
                    className="btn btn-ghost btn-sm"
                    style={{
                      borderColor: plan?.minutes === minutes ? '#6C5CE7' : 'rgba(17,24,39,0.12)',
                      background: plan?.minutes === minutes ? 'rgba(108,92,231,0.12)' : 'white',
                      fontWeight: 700,
                    }}
                  >
                    {minutes} min
                  </button>
                ))}
                <form
                  onSubmit={(event) => { event.preventDefault(); if (customIsValid) planSprint(Number(customMinutes)) }}
                  style={{display:'flex', gap:6, alignItems:'center'}}
                >
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={120}
                    value={customMinutes}
                    onChange={(event) => setCustomMinutes(event.target.value)}
                    placeholder="Custom"
                    aria-label="Custom minutes"
                    style={{width:92}}
                  />
                  <button type="submit" className="btn btn-ghost btn-sm" disabled={!customIsValid}>Plan</button>
                </form>
              </div>

              {planLoading && <p style={{color:'#6B7280', fontSize:'0.85rem', margin:'10px 0 0'}}>Picking the highest-ROI use of your minutes…</p>}
              {planError && <p role="alert" style={{color:'#B91C1C', fontSize:'0.85rem', margin:'10px 0 0'}}>{planError}</p>}

              {plan && (
                <div className="animate-fade-up" style={{marginTop:12, borderRadius:14, border:'1px solid rgba(0,210,160,0.4)', background:'rgba(0,210,160,0.07)', padding:14}}>
                  <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, flexWrap:'wrap'}}>
                    <strong style={{color:'#047857'}}>{plan.title}</strong>
                    <button type="button" onClick={() => sprintTimer.start(plan.minutes)} className="btn btn-ghost btn-sm" style={{fontWeight:700}}>
                      {timer ? 'Restart timer' : `Start ${plan.minutes} min`}
                    </button>
                  </div>
                  <p style={{margin:'8px 0 4px', fontWeight:600, color:'#111827', fontSize:'0.92rem'}}>{plan.headline}</p>
                  <p style={{margin:'0 0 10px', color:'#4B5563', fontSize:'0.82rem', lineHeight:1.55}}>{plan.why}</p>
                  <ol style={{margin:0, paddingLeft:18, color:'#1F2937', fontSize:'0.85rem', lineHeight:1.65}}>
                    {plan.steps.map((step, index) => (
                      <li key={`${step.action}-${index}`}>
                        <strong>{step.minutes} min · {step.action}</strong> — {step.detail}
                      </li>
                    ))}
                  </ol>

                  {timer && (
                    <div style={{marginTop:12, display:'flex', alignItems:'center', gap:10, flexWrap:'wrap'}}>
                      <span
                        role="timer"
                        aria-live="off"
                        style={{fontVariantNumeric:'tabular-nums', fontWeight:800, fontSize:'1.3rem', color: timerDone ? '#047857' : '#1D4ED8'}}
                      >
                        {timerDone ? 'Block complete' : `${formatClock(timer.remaining)} left`}
                      </span>
                      {!timerDone && (
                        <button type="button" onClick={sprintTimer.toggle} className="btn btn-ghost btn-sm">
                          {timerRunning ? 'Pause' : 'Resume'}
                        </button>
                      )}
                      <button type="button" onClick={sprintTimer.stop} className="btn btn-ghost btn-sm">Exit timer</button>
                      {timerDone && <span style={{color:'#047857', fontWeight:700, fontSize:'0.82rem'}}>That is the block done — stop here.</span>}
                    </div>
                  )}

                  <Link href={plan.href} className="btn btn-primary" style={{marginTop:12, width:'100%', padding:'12px'}}>
                    Start now →
                  </Link>
                  {plan.oneThing && (
                    <p style={{margin:'8px 0 0', color:'#6B7280', fontSize:'0.72rem'}}>
                      One focus only — that is the point of a short sprint.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* ── Conversation ── */}
          {messages.map((m,i)=>(
            <div key={i} style={{
              display:'flex', justifyContent:m.role==='user'?'flex-end':'flex-start',
              padding:'4px 0'
            }}>
              <div style={{
                display:'flex', gap:12, maxWidth:'85%',
                flexDirection: m.role === 'user' ? 'row-reverse' : 'row',
                alignItems:'flex-start'
              }}>
                {m.role === 'assistant' ? (
                  <Image
                    src="/mascots/master.png"
                    alt=""
                    width={32}
                    height={32}
                    style={{ borderRadius:'50%', background:'#ECFDF5', flexShrink:0 }}
                  />
                ) : (
                  <div style={{
                    width:32, height:32, background:'#F3F4F6',
                    borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center',
                    fontSize:'0.9rem', flexShrink:0
                  }}><IconUser size="1em" aria-hidden="true" /></div>
                )}

                <div style={{
                  padding:'12px 16px', borderRadius: m.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  fontSize:'0.95rem', lineHeight:1.6, whiteSpace:'pre-wrap',
                  background: m.role === 'user' ? '#10B981' : '#F3F4F6',
                  color: m.role === 'user' ? 'white' : '#1F2937',
                  border: m.role === 'user' ? 'none' : '1px solid #E5E7EB'
                }}>
                  {m.content}{m.role==='assistant'&&loading&&i===messages.length-1&&<span style={{opacity:0.5}}> ▋</span>}
                </div>
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <div className="chat-composer" style={{
          padding:'16px 24px 24px', borderTop:'1px solid #E5E7EB',
          background:'white'
        }}>
          <div style={{
            display:'flex', gap:12, maxWidth:'800px', margin:'0 auto',
            alignItems:'flex-end'
          }}>
            <textarea
              ref={textareaRef}
              className="input"
              placeholder={sprintMode
                ? 'Sprint mode — tell me your minutes and I will answer directly…'
                : 'Ask what to study, or tell me how many minutes you have…'}
              value={input}
              maxLength={messageLimit}
              onChange={e=>setInput(e.target.value)}
              onKeyDown={e=>{
                if (e.key==='Enter'&&!e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              disabled={loading}
              rows={1}
              style={{
                flex:1, resize:'none', minHeight:'48px', maxHeight:'200px',
                borderRadius:'12px', padding:'12px 16px',
                background:'#F3F4F6', border:'1px solid #E5E7EB',
                fontSize:'0.95rem'
              }}
            />
            <button
              onClick={send}
              disabled={loading||!input.trim()}
              style={{
                width:44, height:44, borderRadius:12,
                background: input.trim() ? '#10B981' : '#E5E7EB',
                color: input.trim() ? 'white' : '#9CA3AF',
                border:'none', cursor: input.trim() ? 'pointer' : 'not-allowed',
                display:'flex', alignItems:'center', justifyContent:'center',
                fontSize:'1.1rem', transition:'all 0.2s'
              }}
            >
              {loading ? '...' : '↑'}
            </button>
          </div>
          <p style={{
            textAlign:'center', padding:'8px 0 0', color:'#9CA3AF',
            fontSize:'0.7rem', margin:'4px auto 0', maxWidth:'800px'
          }}>
            {sprintMode
              ? 'Sprint mode: Drilly gives direct answers instead of Socratic questions. '
              : ''}
            Educational only — check AI answers against trusted sources. {input.length.toLocaleString()}/{messageLimit.toLocaleString()} characters per message.
          </p>
        </div>
      </main>
    </div>
  )
}

export default function TutorPageWrapper() {
  return <Suspense fallback={<div style={{padding:24}}>Loading coach...</div>}><TutorContent /></Suspense>
}
