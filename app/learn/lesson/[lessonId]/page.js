'use client'
import { keepStreak } from '@/lib/study/keep-streak'
import CountUp from '@/components/CountUp'
import { Check as IconCheck, Heart as IconHeart, HeartCrack as IconHeartCrack, Layers as IconLayers, Lightbulb as IconLightbulb, LoaderCircle as IconLoaderCircle, PartyPopper as IconPartyPopper, Star as IconStar, Target as IconTarget, Upload as IconUpload, X as IconX } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { hapticImpact, hapticNotify } from '@/lib/native/haptics'
import { shareContent } from '@/lib/native/share'

export default function LessonPage({ params }) {
  const router = useRouter()
  const [lessonId, setLessonId] = useState(null)
  const [lesson, setLesson] = useState(null)
  const [questions, setQuestions] = useState([])
  const [current, setCurrent] = useState(0)
  const [selected, setSelected] = useState(null)
  const [answered, setAnswered] = useState(false)
  const [hearts, setHearts] = useState(5)
  const [xpGained, setXpGained] = useState(0)
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(true)
  const [textInput, setTextInput] = useState('')
  const [shake, setShake] = useState(false)

  useEffect(() => {
    Promise.resolve(params).then(p => setLessonId(p.lessonId))
  }, [params])

  useEffect(() => {
    if (!lessonId) return
    async function load() {
      try {
        const response = await fetch(`/api/lessons/${lessonId}`)
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          setLesson(null)
          setQuestions([])
          setLoading(false)
          return
        }
        setLesson(data.lesson)
        setQuestions(data.questions || [])
      } catch {
        setLesson(null)
        setQuestions([])
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [lessonId])

  const q = questions[current]
  const progress = questions.length > 0 ? ((current) / questions.length) * 100 : 0

  async function submitAnswer(answer) {
    if (answered || !q) return
    hapticImpact('light')
    setSelected(answer)
    setAnswered(true)
    let response
    let result
    try {
      response = await fetch(`/api/lessons/${lessonId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: q.id, selected_answer: answer }),
      })
      result = await response.json().catch(() => ({}))
    } catch {
      setAnswered(false)
      setSelected(null)
      return
    }
    if (!response.ok) {
      setAnswered(false)
      setSelected(null)
      return
    }

    const isCorrect = result.is_correct
    hapticNotify(isCorrect ? 'success' : 'error')
    if (isCorrect) keepStreak()
    const recordedAnswer = result.selected_answer || answer
    setSelected(recordedAnswer)
    if (q.type === 'cloze') setTextInput(recordedAnswer)
    setQuestions(currentQuestions => currentQuestions.map(question => question.id === q.id
      ? {
          ...question,
          correct_answer: result.correct_answer,
          correct_option_id: result.correct_option_id,
          explanation: result.explanation,
          submitted_answer: recordedAnswer,
          submitted_is_correct: result.is_correct,
          already_recorded: result.already_recorded,
        }
      : question))
    if (result.already_recorded) {
      if (result.lesson_completed) setDone(true)
      else setTimeout(() => advance(false, isCorrect, true), 1500)
    } else if (isCorrect) {
      setXpGained(x => x + (Number(result.xp_awarded) || 0))
    } else {
      setHearts(h => h - 1)
      setShake(true)
      setTimeout(() => setShake(false), 600)
    }
    if (!result.already_recorded) setTimeout(() => advance(result.lesson_completed, isCorrect), 1500)
  }

  function handleSelect(opt) {
    submitAnswer(opt.id)
  }

  function handleTrueFalse(answer) {
    submitAnswer(answer)
  }

  function handleCloze() {
    submitAnswer(textInput)
  }

  function advance(lessonCompleted, wasCorrect, alreadyRecorded = false) {
    if (hearts - (wasCorrect || alreadyRecorded ? 0 : 1) <= 0 && !lessonCompleted && current + 1 < questions.length) { setDone(true); return }
    if (lessonCompleted || current + 1 >= questions.length) {
      setDone(true)
    } else {
      setCurrent(c => c + 1)
      setSelected(null)
      setAnswered(false)
      setTextInput('')
    }
  }

  if (loading) return (
    <div style={{minHeight:'100dvh',display:'flex',alignItems:'center',justifyContent:'center',background:'#0F0A1A',color:'#F8F7FF'}}>
      <div className="animate-spin" style={{fontSize:'2rem'}}><IconLoaderCircle size="1em" aria-hidden="true" /></div>
    </div>
  )

  if (done) return (
    <div style={{minHeight:'100dvh',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',background:'#0F0A1A',color:'#F8F7FF',gap:24,padding:24}}>
      <div className="" style={{textAlign:'center'}}>
        <div style={{fontSize:'5rem',marginBottom:16}}>{hearts > 0 ? <IconPartyPopper size="1em" aria-hidden="true" /> : <IconHeartCrack size="1em" aria-hidden="true" />}</div>
        <h1 style={{marginBottom:8}}>{hearts > 0 ? 'Lesson Complete!' : 'Out of Hearts'}</h1>
        <p style={{color:'#A29BCC',marginBottom:24}}>{hearts > 0 ? `You earned ${xpGained} XP!` : 'Better luck next time!'}</p>
        {hearts > 0 && <div style={{fontSize:'2rem',fontWeight:700,color:'#FDCB6E',marginBottom:32}}>+<CountUp value={xpGained} /> XP <IconStar size="1em" aria-hidden="true" /></div>}
        <div style={{display:'flex',gap:12,justifyContent:'center',flexWrap:'wrap'}}>
        <button className="btn btn-primary" onClick={() => router.push('/learn')}>Continue Learning →</button>
        {hearts > 0 && <button className="btn btn-ghost" onClick={() => shareContent({
          title: 'MedDrill lesson',
          text: `I just earned ${xpGained} XP in a MedDrill lesson.`,
        })}><IconUpload size="1em" aria-hidden="true" /> Share</button>}
        </div>
        {lesson?.is_sample && (
          <div className="card" style={{marginTop:8,padding:20,width:'100%',maxWidth:520,textAlign:'left',background:'rgba(0,210,160,0.06)',border:'1px solid rgba(0,210,160,0.25)'}}>
            <div style={{color:'#00D2A0',fontSize:'0.7rem',fontWeight:800,letterSpacing:'0.06em',textTransform:'uppercase',marginBottom:6}}>
              Next in the sample pack
            </div>
            <p style={{color:'#A29BCC',fontSize:'0.86rem',lineHeight:1.6,margin:'0 0 14px'}}>
              Keep the loop going: review the cards, then try the board-style questions.
            </p>
            <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
              <button className="btn btn-secondary btn-sm" onClick={() => router.push(`/flashcards?source=materials&doc=${lesson.document_id}`)}>
                <IconLayers size="1em" aria-hidden="true" /> Review flashcards
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => router.push(`/qbank?source=materials&doc=${lesson.document_id}`)}>
                <IconTarget size="1em" aria-hidden="true" /> Practice questions
              </button>
            </div>
            <p style={{color:'#6B6490',fontSize:'0.72rem',margin:'12px 0 0'}}>Original MedDrill content · CC BY 4.0</p>
          </div>
        )}
      </div>
    </div>
  )

  if (!q) return null

  return (
    <div style={{minHeight:'100dvh',background:'#0F0A1A',color:'#F8F7FF',padding:'24px'}}>
      {/* Header */}
      <div style={{maxWidth:680,margin:'0 auto'}}>
        <div style={{display:'flex',alignItems:'center',gap:16,marginBottom:24}}>
          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => router.push('/learn')} style={{flexShrink:0}}><IconX size="1em" aria-hidden="true" /></button>
          <div style={{flex:1}}>
            <div className="progress-bar"><div className="progress-fill" style={{width:`${progress}%`}} /></div>
          </div>
          <div className="hearts">{Array.from({length:5}).map((_,i)=>(
            <span key={i} className={`heart${i >= hearts?' lost':''}`}><IconHeart size="1em" aria-hidden="true" /></span>
          ))}</div>
        </div>

        {/* Question */}
        <div className={`question-card${shake?' animate-shake':''}`}>
          <div style={{ marginBottom: 8 }}>
            <span className="badge badge-primary">{(q.type || q.question_type || 'question').replaceAll('_', ' ').toUpperCase()}</span>
          </div>
          <h2 style={{fontSize:'1.3rem',marginBottom:28,lineHeight:1.5}}>{q.question_text}</h2>

          {/* MCQ */}
          {q.question_type==='mcq' && q.options && (
            <div style={{display:'flex',flexDirection:'column',gap:12}}>
              {(typeof q.options==='string'?JSON.parse(q.options):q.options).map(opt=>{
                let cls='option-btn'
                if(answered){
                  if(opt.id===q.correct_option_id) cls+=' correct'
                  else if(selected===opt.id) cls+=q.submitted_answer===undefined ? ' selected' : ' incorrect'
                } else if(selected===opt.id) cls+=' selected'
                return (
                  <button key={opt.id} className={cls} onClick={()=>handleSelect(opt)} disabled={answered}>
                    <span className="option-label">{opt.id.toUpperCase()}</span>
                    <span>{opt.text}</span>
                    {answered&&opt.id===q.correct_option_id&&<span style={{marginLeft:'auto'}}><IconCheck size="1em" aria-hidden="true" /></span>}
                    {answered&&selected===opt.id&&opt.id!==q.correct_option_id&&<span style={{marginLeft:'auto'}}><IconX size="1em" aria-hidden="true" /></span>}
                  </button>
                )
              })}
            </div>
          )}

          {/* True/False */}
          {q.question_type==='true_false' && (
            <div style={{display:'flex',gap:16}}>
              {['true','false'].map(val=>{
                let style={flex:1,padding:'20px',fontSize:'1.1rem',fontWeight:700,border:'1.5px solid',borderRadius:12,cursor:'pointer',transition:'all 0.2s'}
                if(answered){
                  if(val.toLowerCase()===String(q.correct_answer).toLowerCase()) style={...style,borderColor:'#00D2A0',background:'rgba(0,210,160,0.15)',color:'#00D2A0'}
                  else if(val===selected) style={...style,borderColor:'#FF6B6B',background:'rgba(255,107,107,0.15)',color:'#FF6B6B'}
                  else style={...style,borderColor:'#2D2654',color:'#6B6490'}
                } else {
                  style={...style,borderColor:'#2D2654',background:'#1A1432',color:'#F8F7FF'}
                }
                return <button key={val} style={style} onClick={()=>handleTrueFalse(val)} disabled={answered}>{val==='true'?'True':'False'}</button>
              })}
            </div>
          )}

          {/* Cloze */}
          {q.question_type==='cloze' && (
            <div>
              <input
                className="input"
                placeholder="Type your answer..."
                value={textInput}
                onChange={e=>setTextInput(e.target.value)}
                onKeyDown={e=>e.key==='Enter'&&!answered&&handleCloze()}
                disabled={answered}
                style={{marginBottom:12,borderColor: answered?(selected===q.correct_answer?'#00D2A0':'#FF6B6B'):'#2D2654'}}
                autoFocus
              />
              {!answered && <button className="btn btn-primary" style={{width:'100%'}} onClick={handleCloze} disabled={!textInput.trim()}>Check Answer</button>}
              {answered && <div style={{padding:'12px 16px',borderRadius:8,background:q.submitted_is_correct?'rgba(0,210,160,0.15)':'rgba(255,107,107,0.15)',color:q.submitted_is_correct?'#00D2A0':'#FF6B6B',fontWeight:600}}>
                {q.submitted_is_correct?'Correct!':'Answer:'+q.correct_answer}
              </div>}
            </div>
          )}

          {/* Explanation */}
          {answered && q.explanation && (
            <div style={{marginTop:20,padding:'16px',background:'rgba(108,92,231,0.1)',border:'1px solid rgba(108,92,231,0.3)',borderRadius:12,fontSize:'0.9rem',lineHeight:1.6,color:'#A29BCC',animationDelay:'0.3s'}} className="">
              <strong style={{color:'#8B7CF6'}}><IconLightbulb size="1em" aria-hidden="true" /> Explanation:</strong> {q.explanation}
            </div>
          )}
        </div>

        <div style={{textAlign:'center',marginTop:24,color:'#6B6490',fontSize:'0.85rem'}}>
          {current + 1} / {questions.length}
          {answered && q.submitted_answer !== undefined && (
            <div role="status" style={{ marginTop: 12, color: '#A29BCC' }}>
              {q.submitted_is_correct ? 'Correct answer' : 'Your answer'}: {q.submitted_answer}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
