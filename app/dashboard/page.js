import { Upload as IconNoUpload, Layers as IconNoCards, Target as IconNoWeak } from 'lucide-react'
import EmptyState from '@/components/EmptyState'
import { Brain as IconBrain, CircleCheck as IconCircleCheck, FileText as IconFileText, Flame as IconFlame, Hand as IconHand, Layers as IconLayers, Medal as IconMedal, Mic as IconMic, Microscope as IconMicroscope, Siren as IconSiren, Star as IconStar, Stethoscope as IconStethoscope, Swords as IconSwords, Target as IconTarget, Trophy as IconTrophy, Upload as IconUpload } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import Sidebar from '@/components/layout/Sidebar'
import { Hearts } from '@/components/Celebration'
import SprintWidget from '@/components/coach/SprintWidget'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadCoachSnapshot } from '@/lib/coach/snapshot'
import { LAST_FMGE, shouldAskForResult, planRetakeRescue } from '@/lib/fmge/outcome'
import ResultCheckIn from '@/components/fmge/ResultCheckIn'
import { examCountdown } from '@/lib/fmge/exam-date'
import { resolveNextFmge } from '@/lib/fmge/exam-date-feed'
import { QBANK_QUESTIONS } from '@/lib/data/qbank'
import SamplePackCard from '@/components/SamplePackCard'
import EmailVerificationBanner from '@/components/EmailVerificationBanner'
import { loadSamplePack } from '@/lib/samples/load'

const DAILY_GOALS = [
  { icon: IconFileText, label: 'Answer 20 Qs', target: 20, type: 'questions' },
  { icon: IconLayers, label: 'Review 10 cards', target: 10, type: 'reviews' },
  { icon: IconFlame, label: '3 day streak', target: 3, type: 'streak' },
]

const ACTIONS = [
  { href: '/qbank', icon: IconTarget, label: 'QBank Drill', xp: 0, color: '#1E40AF', bg: 'rgba(30,64,175,0.15)', desc: 'Board-style questions' },
  { href: '/simulate', icon: IconMicroscope, label: 'Exam Sim', xp: 0, color: '#3B82F6', bg: 'rgba(59,130,246,0.15)', desc: 'Timed blocks' },
  { href: '/fmge', icon: IconStethoscope, label: 'FMGE Prep', xp: 0, color: '#6C5CE7', bg: 'rgba(108,92,231,0.15)', desc: 'Timed FMGE mocks' },
  { href: '/flashcards', icon: IconLayers, label: 'Flashcards', xp: 0, color: '#0D9488', bg: 'rgba(13,148,136,0.15)', desc: 'Spaced repetition' },
  { href: '/battle', icon: IconSwords, label: 'Battle', xp: 0, color: '#F59E0B', bg: 'rgba(245,158,11,0.15)', desc: 'PvP duels' },
  { href: '/tutor', icon: IconBrain, label: 'AI Tutor', xp: 0, color: '#7C3AED', bg: 'rgba(124,58,237,0.15)', desc: 'Ask anything' },
  { href: '/voice', icon: IconMic, label: 'Talk to Drilly', xp: 0, color: '#0D9488', bg: 'rgba(0,210,160,0.15)', desc: 'Hands-free revision' },
  { href: '/upload', icon: IconUpload, label: 'Upload', xp: 0, color: '#EF4444', bg: 'rgba(239,68,68,0.15)', desc: 'New material' },
]

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  const nextFmge = await resolveNextFmge()
  const { data: fmgeOutcome } = await createAdminClient().from('fmge_outcomes').select('outcome,score,carryover_requested').eq('user_id', user.id).eq('session', LAST_FMGE.session).maybeSingle()
  const { data: documents } = await supabase.from('documents').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(3)
  const samplePack = await loadSamplePack(supabase, user.id)
  const { data: recentLessons } = await supabase.from('lessons').select('*,documents(title)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(3)
  const { data: dueFlashcards } = await supabase.from('flashcards').select('id').eq('user_id', user.id).lte('next_review_at', new Date().toISOString())
  const { data: leaderboard } = await supabase.from('leaderboard_profiles').select('id,full_name,xp,streak_days,level').order('xp', { ascending: false }).limit(3)

  // Count completed questions and card reviews since the start of today (UTC).
  const todayStart = new Date()
  todayStart.setUTCHours(0, 0, 0, 0)
  const [{ count: todayQuestionsAnswered }, { count: todayReviews }] = await Promise.all([
    supabase.from('qbank_attempts').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).gte('created_at', todayStart.toISOString()),
    supabase.from('flashcard_reviews').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).gte('created_at', todayStart.toISOString()),
  ])

  const dueCount = dueFlashcards?.length || 0
  const xp = profile?.xp || 0
  const levelXP = xp % 1000
  const nextLevel = Math.floor(xp / 1000) + 1
  const currentLevel = profile?.level || 1
  const streak = profile?.streak_days || 0
  const hearts = profile?.hearts ?? 5 // real value from DB, defaults to 5

  const safeProfile = {
    full_name: profile?.full_name || null,
    email: profile?.email || null,
    xp,
    level: currentLevel,
    streak_days: streak,
  }

  // Drilly's ranked weak spots. study_attempts is service-role only, so this
  // read uses the admin client scoped to the session user. Before migration
  // 010 is applied the snapshot still works from the older attempt tables.
  let coach = null
  try {
    coach = await loadCoachSnapshot(createAdminClient(), user.id, { qbankQuestions: QBANK_QUESTIONS })
  } catch (e) {
    console.error('[Dashboard] Coach snapshot unavailable:', e.message)
  }

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const firstName = profile?.full_name?.split(' ')[0] || 'Doctor'

  return (
    <div style={{display:'flex'}}>
      <Sidebar profile={safeProfile} />
      <main className="main-content" style={{padding:'32px'}}>
        
        {/* ── HEADER: Greeting + Hearts + Streak ── */}
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:24,flexWrap:'wrap',gap:16}}>
          <div>
            <h1 style={{fontSize:'1.8rem',marginBottom:4}}>
              {greeting}, {firstName} <IconHand size="1em" aria-hidden="true" />
            </h1>
            <p style={{color:'#A29BCC',fontSize:'0.9rem'}}>
              {streak > 0 ? `${streak}-day streak! Keep it alive today.` : 'Start your streak today — just 1 lesson!'}
            </p>
          </div>
          <Hearts count={hearts} max={5} />
        </div>

        {/* ── EMAIL VERIFICATION NUDGE ── */}
        {user.user_metadata?.email_verification_pending && user.email && (
          <EmailVerificationBanner email={user.email} />
        )}

        {/* ── FMGE COUNTDOWN ── */}
        {(() => {
          const exam = examCountdown(nextFmge)
          if (exam.status === 'past') return null
          return (
            <div className="card" style={{marginBottom:24,padding:'20px 24px',border:'1px solid rgba(245,158,11,0.4)',background:'rgba(245,158,11,0.06)',display:'flex',alignItems:'center',justifyContent:'space-between',gap:16,flexWrap:'wrap'}}>
              <div>
                <div style={{fontSize:'0.8rem',color:'#F59E0B',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:4}}>Next FMGE</div>
                {exam.status === 'scheduled' ? (
                  <>
                    <div style={{fontSize:'1.6rem',fontWeight:700}}>{exam.days === 0 ? 'Exam day. Good luck!' : `${exam.days} ${exam.days === 1 ? 'day' : 'days'} to go`}</div>
                    <div style={{color:'#94A3B8',fontSize:'0.9rem'}}>{exam.dateLabel}{exam.weeks > 0 ? ` · ${exam.weeks} timed ${exam.weeks === 1 ? 'mock' : 'mocks'} if you sit one a week` : ''}</div>
                    {nextFmge.source === 'news' && (
                      <div style={{color:'#64748B',fontSize:'0.78rem',marginTop:4}}>Reported by {nextFmge.outlets} news outlets. Confirm on <a href="https://natboard.edu.in" target="_blank" rel="noopener noreferrer" style={{color:'#60A5FA'}}>natboard.edu.in</a>.</div>
                    )}
                  </>
                ) : (
                  <>
                    <div style={{fontSize:'1.3rem',fontWeight:700}}>{exam.window}</div>
                    <div style={{color:'#94A3B8',fontSize:'0.9rem'}}>NBEMS hasn&apos;t announced the date yet. The countdown starts the day it does.</div>
                  </>
                )}
              </div>
              <Link href="/fmge/mock" className="btn btn-primary" style={{whiteSpace:'nowrap'}}>Take a timed mock</Link>
            </div>
          )
        })()}

        {/* ── LEVEL PROGRESS BAR (Duolingo style) ── */}
        <div className="card" style={{marginBottom:24,padding:'20px 24px',border:'1px solid rgba(108,92,231,0.3)'}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
            <div style={{display:'flex',alignItems:'center',gap:12}}>
              <div className="level-badge">{currentLevel}</div>
              <div>
                <div style={{fontWeight:700,fontSize:'1rem',fontFamily:"'Space Grotesk',sans-serif"}}>Level {currentLevel}</div>
                <div style={{color:'#A29BCC',fontSize:'0.78rem'}}>{1000 - levelXP} XP to Level {currentLevel + 1}</div>
              </div>
            </div>
            <div style={{display:'flex',alignItems:'center',gap:16}}>
              <span style={{color:'#FDCB6E',fontWeight:700,fontSize:'0.9rem'}}><IconStar size="1em" aria-hidden="true" /> {xp.toLocaleString()} XP</span>
            </div>
          </div>
          <div className="xp-bar-glow">
            <div className="fill" style={{width:`${(levelXP/1000)*100}%`}} />
          </div>
        </div>

        {/* ── FIRST-RUN SAMPLE PACK ── */}
        {samplePack ? (
          <SamplePackCard sample={samplePack} style={{ marginBottom: 24 }} />
        ) : !documents?.length ? (
          <SamplePackCard style={{ marginBottom: 24 }} />
        ) : null}

        {/* ── FMGE RESULT CHECK-IN / RETAKE RESCUE ── */}
        {(!coach?.examTarget || coach.examTarget === 'FMGE') && (() => {
          if (shouldAskForResult(fmgeOutcome)) return <ResultCheckIn label={LAST_FMGE.label} />
          if (fmgeOutcome?.outcome === 'passed') {
            return (
              <div className="card" style={{marginBottom:24,padding:'20px 24px',border:'1px solid rgba(0,210,160,0.4)'}}>
                <h2 style={{fontSize:'1.1rem',margin:'0 0 6px',fontFamily:"'Space Grotesk',sans-serif"}}>You cleared {LAST_FMGE.label}. Congratulations, doctor.</h2>
                <p style={{color:'#94A3B8',fontSize:'0.9rem',margin:0}}>Thank you for telling us. Your result helps the next student get an honest estimate.</p>
              </div>
            )
          }
          if (fmgeOutcome?.outcome !== 'not_passed') return null
          const exam = examCountdown(nextFmge)
          const rescue = planRetakeRescue({ score: fmgeOutcome.score, passPlan: coach?.passPlan, weeksLeft: exam.status === 'scheduled' ? exam.weeks : null })
          return (
            <div className="card" style={{marginBottom:24,padding:'20px 24px',border:'1px solid rgba(245,158,11,0.45)'}}>
              <h2 style={{fontSize:'1.1rem',margin:'0 0 6px',fontFamily:"'Space Grotesk',sans-serif"}}>Your retake plan</h2>
              <p style={{color:'#CBD5E1',fontSize:'0.9rem',margin:'0 0 12px'}}>
                {rescue.gap !== null
                  ? <>You need about <strong>{rescue.gap} more marks</strong> to clear with a margin{fmgeOutcome.score !== null ? ` (you scored ${fmgeOutcome.score})` : ' (from MedDrill\'s estimate)'}. Most repeat takers miss by a few subjects, not the whole syllabus.</>
                  : <>Practise a little across subjects so MedDrill can size the gap. A timed mock is the fastest way.</>}
              </p>
              {rescue.targets.length > 0 && (
                <>
                  <div style={{fontSize:'0.8rem',color:'#94A3B8',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:6}}>Where to find them</div>
                  <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:12}}>
                    {rescue.targets.map((t) => (
                      <div key={t.subject} style={{display:'flex',justifyContent:'space-between',gap:12,fontSize:'0.9rem'}}>
                        <span>{t.subject}</span><span style={{color:'#F59E0B',fontWeight:600}}>+{t.marks}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <p style={{color:'#94A3B8',fontSize:'0.85rem',margin:'0 0 12px'}}>
                Pace: {rescue.questionsPerDay} questions a day and {rescue.mocksPerWeek} timed mocks a week{exam.status === 'scheduled' ? ` for the ${rescue.weeks} weeks to ${exam.dateLabel}` : ' until the next session'}.
              </p>
              {fmgeOutcome.carryover_requested && (
                <p style={{color:'#00D2A0',fontSize:'0.85rem',margin:'0 0 12px'}}>Your pass carries over to the next FMGE at no cost. We&apos;ll confirm the new end date by email.</p>
              )}
              <Link href="/fmge/mock" className="btn btn-primary">Start a timed mock</Link>
            </div>
          )
        })()}

        {/* ── FMGE PASS LINE ── */}
        {coach?.passPlan && (!coach.examTarget || coach.examTarget === 'FMGE') && (() => {
          const plan = coach.passPlan
          if (!plan.hasData) {
            return (
              <div className="card" style={{marginBottom:24,padding:'20px 24px',border:'1px solid rgba(108,92,231,0.35)'}}>
                <h2 style={{fontSize:'1.1rem',margin:'0 0 6px',fontFamily:"'Space Grotesk',sans-serif"}}>Your FMGE pass line</h2>
                <p style={{color:'#94A3B8',fontSize:'0.9rem',margin:'0 0 14px'}}>Answer some questions and MedDrill estimates your score against the 150/300 pass mark, then shows which subjects add the most marks for you.</p>
                <Link href="/fmge/mock" className="btn btn-primary">Take a timed mock</Link>
              </div>
            )
          }
          const good = plan.passChance >= 70
          const colour = good ? '#00D2A0' : plan.passChance >= 40 ? '#F59E0B' : '#F87171'
          return (
            <div className="card" style={{marginBottom:24,padding:'20px 24px',border:`1px solid ${colour}55`}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',flexWrap:'wrap',gap:8,marginBottom:10}}>
                <h2 style={{fontSize:'1.1rem',margin:0,fontFamily:"'Space Grotesk',sans-serif"}}>Your FMGE pass line</h2>
                <span style={{color:'#64748B',fontSize:'0.8rem'}}>{plan.hasData ? `From your ${plan.answered} answers` : 'No answers yet'}</span>
              </div>
              <div style={{display:'flex',alignItems:'baseline',gap:12,flexWrap:'wrap'}}>
                <span style={{fontSize:'2.2rem',fontWeight:700,color:colour}}>{plan.passChance}%</span>
                <span style={{color:'#CBD5E1'}}>chance of passing if the exam were today</span>
              </div>
              <div style={{position:'relative',height:10,background:'#1E293B',borderRadius:6,margin:'14px 0 6px'}}>
                <div style={{width:`${Math.min(100, plan.expectedScore / 3)}%`,height:'100%',background:colour,borderRadius:6}} />
                <div title="Pass mark: 150" style={{position:'absolute',left:'50%',top:-4,bottom:-4,width:2,background:'#F8FAFC'}} />
              </div>
              <div style={{color:'#94A3B8',fontSize:'0.85rem',marginBottom:14}}>
                Estimated {plan.expectedScore}/300 · pass mark 150{plan.marksToPass > 0 ? ` · ${plan.marksToPass} marks to go` : ' · above the line'}
              </div>
              {plan.focus.length > 0 && (
                <>
                  <div style={{fontSize:'0.8rem',color:'#94A3B8',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:6}}>Where your next marks are</div>
                  <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:14}}>
                    {plan.focus.map((f) => (
                      <div key={f.subject} style={{display:'flex',justifyContent:'space-between',gap:12,fontSize:'0.9rem'}}>
                        <span>{f.subject} <span style={{color:'#64748B'}}>({f.marks} marks in the paper{f.practised ? `, you score ~${f.accuracy}%` : ', barely practised'})</span></span>
                        <span style={{color:colour,fontWeight:600,whiteSpace:'nowrap'}}>up to +{Math.round(f.gainable)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {plan.coverage < 50 && (
                <p style={{color:'#64748B',fontSize:'0.8rem',margin:'0 0 12px'}}>Rough estimate: you have enough answers in subjects worth {plan.coverage}% of the paper. Subjects you haven&apos;t practised count at a typical candidate&apos;s level. A timed mock sharpens it fastest.</p>
              )}
              <Link href="/fmge/mock" className="btn btn-primary" style={{whiteSpace:'nowrap'}}>Take a timed mock</Link>
            </div>
          )
        })()}

        {/* ── DRILLY COACH: study this first + sprint ── */}
        {coach && (
          <div style={{marginBottom:24}}>
            <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:12,flexWrap:'wrap'}}>
              <Image src="/mascots/master.png" alt="Drilly" width={34} height={34} style={{borderRadius:'50%',background:'rgba(0,210,160,0.12)'}} />
              <h2 style={{fontSize:'1.1rem',margin:0,fontFamily:"'Space Grotesk',sans-serif"}}>Drilly&apos;s coach</h2>
              {typeof coach.accuracy7d === 'number' && (
                <span className="badge" style={{background:'rgba(139,124,246,0.15)',color:'#B7ACE8',border:'1px solid rgba(139,124,246,0.3)'}}>
                  Last 7 days · {coach.accuracy7d}%
                </span>
              )}
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',gap:16}}>
              <div className="card" style={{padding:20,border:'1.5px solid rgba(0,210,160,0.35)',background:'rgba(0,210,160,0.06)'}}>
                <div style={{fontSize:'0.7rem',letterSpacing:'0.08em',textTransform:'uppercase',color:'#00D2A0',fontWeight:700,marginBottom:6}}>
                  Study this first
                </div>
                <strong style={{display:'block',fontSize:'1rem',marginBottom:6}}>
                  {coach.nextAction?.label || 'Start with a short drill'}
                </strong>
                <p style={{margin:'0 0 12px',color:'#A29BCC',fontSize:'0.85rem',lineHeight:1.55}}>
                  {coach.nextAction?.detail || 'Answer a short QBank set so Drilly can find your weak spots.'}
                </p>
                {!(coach.topics || []).some(topic => topic.attempts >= 3) && (
                  <p style={{margin:'0 0 8px',color:'#C9C4E6',fontSize:'0.85rem'}}><IconNoWeak size="1em" aria-hidden="true" /> No weak spots yet. A few drills will show them.</p>
                )}
                {(coach.topics || []).filter(topic => topic.attempts >= 3).slice(0,3).map(topic => {
                  const mastery = topic.mastery ?? topic.accuracy
                  const colour = mastery < 60 ? '#FF6B6B' : mastery < 80 ? '#FDCB6E' : '#00D2A0'
                  return (
                    <div key={`${topic.subject}-${topic.topic}-${topic.exam || ''}`} style={{marginBottom:8}}>
                      <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:'0.78rem',color:'#C9C4E6'}}>
                        <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{topic.topic}</span>
                        <strong style={{color:colour,flexShrink:0}}>{mastery}%</strong>
                      </div>
                      <div style={{height:6,borderRadius:999,background:'rgba(255,255,255,0.07)',marginTop:4}}>
                        <div style={{width:`${Math.max(2, Math.min(100, mastery))}%`,height:'100%',borderRadius:999,background:colour}} />
                      </div>
                    </div>
                  )
                })}
                <Link href={coach.nextAction?.href || '/qbank'} className="btn btn-primary btn-sm" style={{marginTop:12,width:'100%',textAlign:'center'}}>
                  Start now →
                </Link>
              </div>
              <SprintWidget />
            </div>
          </div>
        )}

        {/* ── QUICK ACTION GRID (Home Screen Cards) ── */}
        <div style={{marginBottom:24}}>
          <h2 style={{fontSize:'1.1rem',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif"}}>What do you want to do?</h2>
          <div className="grid-3" style={{gridTemplateColumns:'repeat(auto-fill,minmax(min(160px,100%),1fr))'}}>
            {ACTIONS.map(action => (
              <Link key={action.href} href={action.href} className="card card-glow" style={{
                display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',
                padding:'24px 16px',textAlign:'center',gap:10,
                background: action.bg,
                border:`1.5px solid ${action.color}30`,
                transition:'all 0.2s',
                minHeight: 140
              }}>
                <div style={{fontSize:'2rem'}}><action.icon size="1em" aria-hidden="true" /></div>
                <div style={{fontWeight:700,fontSize:'0.92rem',color:action.color}}>{action.label}</div>
                <div style={{fontSize:'0.72rem',color:'#6B6490',marginTop:2}}>{action.desc}</div>
              </Link>
            ))}
          </div>
        </div>

        {/* ── TALK TO DRILLY (voice weak-spot revision) ── */}
        <div className="card" style={{
          marginBottom: 24, padding: '20px 24px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap',
          background: 'rgba(0,210,160,0.06)', border: '1px solid rgba(0,210,160,0.25)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 240 }}>
            <div style={{ fontSize: '2rem',}}><IconMic size="1em" aria-hidden="true" /></div>
            <div>
              <div style={{ fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700, fontSize: '1rem' }}>Too tired to read?</div>
              <div style={{ color: '#A29BCC', fontSize: '0.82rem', lineHeight: 1.5 }}>
                Talk to Drilly out loud — the mascot quizzes your weak spots hands free.
              </div>
            </div>
          </div>
          <Link href="/voice" className="btn btn-secondary" style={{ flexShrink: 0 }}>
            Start voice mode
          </Link>
        </div>

        {/* ── DAILY GOAL PROGRESS ── */}
        <div className="daily-goal-widget" style={{marginBottom:24}}>
          <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:16}}>
            <div style={{fontSize:'1.4rem'}}><IconTarget size="1em" aria-hidden="true" /></div>
            <h3 style={{fontFamily:"'Space Grotesk',sans-serif",fontWeight:700}}>Daily Goals</h3>
            <span className="badge badge-warning" style={{marginLeft:'auto'}}>RESETS AT MIDNIGHT</span>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(140px,100%),1fr))',gap:12}}>
            {DAILY_GOALS.map(goal => {
              // Compute real progress from DB
              let current = 0
              if (goal.type === 'questions') current = todayQuestionsAnswered || 0
              else if (goal.type === 'reviews') current = todayReviews || 0
              else if (goal.type === 'streak') current = streak
              const progress = Math.min((current / goal.target) * 100, 100)
              const isDone = progress >= 100
              return (
                <div key={goal.label} style={{
                  padding:'16px',borderRadius:14,
                  background: isDone ? 'rgba(0,210,160,0.06)' : 'rgba(255,255,255,0.03)',
                  border: isDone ? '1px solid rgba(0,210,160,0.3)' : '1px solid rgba(255,255,255,0.07)',
                  textAlign:'center',transition:'all 0.3s'
                }}>
                  <div style={{fontSize:'1.8rem',marginBottom:8}}>{isDone ? <IconCircleCheck size="1em" aria-hidden="true" /> : <goal.icon size="1em" aria-hidden="true" />}</div>
                  <div style={{fontWeight:700,fontSize:'0.85rem',marginBottom:6}}>{goal.label}</div>
                  <div className="progress-bar" style={{marginBottom:6}}>
                    <div className="progress-fill" style={{width:`${progress}%`, background: isDone ? '#00D2A0' : undefined}} />
                  </div>
                  <div style={{color: isDone ? '#00D2A0' : '#6B6490',fontSize:'0.72rem'}}>
                    {isDone ? 'Done!' : `${Math.round(progress)}% done`}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(340px,100%),1fr))',gap:24}}>
          
          {/* ── FLASHCARDS DUE ── */}
          {dueCount === 0 && <EmptyState icon={IconNoCards} line="No flashcards due. You're caught up." href="/qbank" action="Do a drill" />}
          {!documents?.length && <EmptyState icon={IconNoUpload} line="No uploads yet. Your notes can become questions." href="/upload" action="Upload notes" />}
          {dueCount > 0 && (
            <div className="card" style={{
              border:`2px solid ${dueCount >= 10 ? '#FF6B6B' : 'rgba(0,210,160,0.5)'}`,
              borderBottom:'6px solid rgba(0,210,160,0.5)',
              textAlign:'center',padding:28,
              background: dueCount >= 10 ? 'rgba(255,107,107,0.08)' : 'rgba(0,210,160,0.06)'
            }}>
              <div style={{fontSize:'3rem',marginBottom:12,}}>
                {dueCount >= 10 ? <IconSiren size="1em" aria-hidden="true" /> : <IconLayers size="1em" aria-hidden="true" />}
              </div>
              <div style={{fontFamily:"'Space Grotesk',sans-serif",fontWeight:800,fontSize:'2.8rem',color:'#00D2A0',letterSpacing:'-0.04em'}}>
                {dueCount}
              </div>
              <div style={{color:'#A29BCC',fontSize:'0.85rem',fontWeight:600,textTransform:'uppercase',letterSpacing:'0.04em',marginBottom:20}}>
                cards due now
              </div>
              <Link href="/flashcards" className="btn btn-secondary" style={{width:'100%',boxShadow:'0 6px 0 #00A67E'}}>
                Review Now <IconBrain size="1em" aria-hidden="true" />
              </Link>
            </div>
          )}

          {/* ── RECENT LESSONS ── */}
          {recentLessons?.length > 0 && (
            <div className="card">
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:16}}>
                <h3 style={{fontSize:'1rem',fontFamily:"'Space Grotesk',sans-serif"}}>Continue Learning</h3>
                <Link href="/learn" style={{color:'#8B7CF6',fontSize:'0.8rem',fontWeight:600}}>View All</Link>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:8}}>
                {recentLessons.map(lesson => (
                  <Link key={lesson.id} href={`/learn/lesson/${lesson.id}`} style={{
                    display:'flex',alignItems:'center',justifyContent:'space-between',
                    padding:'12px 16px',borderRadius:12,
                    background:'rgba(255,255,255,0.03)',border:'1px solid rgba(255,255,255,0.06)',
                    transition:'all 0.2s',gap:12
                  }}>
                    <div style={{display:'flex',alignItems:'center',gap:10,minWidth:0}}>
                      <span style={{fontSize:'1.2rem',flexShrink:0}}>{lesson.is_completed ? <IconCircleCheck size="1em" aria-hidden="true" /> : <IconFileText size="1em" aria-hidden="true" />}</span>
                      <div style={{minWidth:0}}>
                        <div style={{fontWeight:600,fontSize:'0.88rem',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{lesson.title}</div>
                        <div style={{color:'#6B6490',fontSize:'0.72rem'}}>{lesson.documents?.title}</div>
                      </div>
                    </div>
                    <span style={{color:'#FDCB6E',fontSize:'0.8rem',fontWeight:700,flexShrink:0}}>+{lesson.xp_reward} XP</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* ── TOP LEADERBOARD ── */}
          <div className="card">
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:16}}>
              <h3 style={{fontSize:'1rem',fontFamily:"'Space Grotesk',sans-serif"}}><IconTrophy size="1em" aria-hidden="true" /> Top Students</h3>
              <Link href="/leaderboard" style={{color:'#8B7CF6',fontSize:'0.8rem',fontWeight:600}}>Full Board →</Link>
            </div>
            {leaderboard?.map((p, i) => (
              <div key={p.id} style={{
                display:'flex',alignItems:'center',gap:10,padding:'10px 0',
                borderBottom: i < leaderboard.length - 1 ? '1px solid #2D2654' : 'none'
              }}>
                <span style={{
                  width:28,height:28,borderRadius:'50%',flexShrink:0,
                  background: i === 0 ? '#FDCB6E' : i === 1 ? '#A0A0A0' : '#CD7F32',
                  display:'flex',alignItems:'center',justifyContent:'center',fontSize:'0.7rem',fontWeight:700
                }}>
                  {i === 0 ? <IconMedal size="1em" aria-hidden="true" /> : i === 1 ? <IconMedal size="1em" aria-hidden="true" /> : i === 2 ? <IconMedal size="1em" aria-hidden="true" /> : i + 1}
                </span>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{
                    fontWeight:600,fontSize:'0.85rem',
                    overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',
                    color: p.id === user.id ? '#8B7CF6' : 'inherit'
                  }}>
                    {p.full_name}{p.id === user.id ? ' (you)' : ''}
                  </div>
                </div>
                <span style={{color:'#FDCB6E',fontSize:'0.82rem',fontWeight:700}}>{p.xp.toLocaleString()} XP</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── STUDY ENCOURAGEMENT ── */}
        <div style={{marginTop:24,padding:'16px 20px',borderRadius:14,background:'rgba(255,255,255,0.03)',border:'1px solid rgba(255,255,255,0.07)',color:'#A29BCC',fontSize:'0.85rem'}}>
          Small, steady sessions count. Pick one task and start when you’re ready.
        </div>
      </main>
    </div>
  )
}