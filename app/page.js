import { Brain as IconBrain, File as IconFile, Flame as IconFlame, Gamepad2 as IconGamepad2, GraduationCap as IconGraduationCap, Mic as IconMic, Rocket as IconRocket, Stethoscope as IconStethoscope, Swords as IconSwords, Zap as IconZap } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'

export const metadata = {
  title: 'MedDrill: FMGE practice, free beta',
  description: 'Practise FMGE previous-year questions in ENT, Microbiology and Pathology, take a timed mock, and turn your own notes into questions and review cards.',
  openGraph: {
    title: 'MedDrill: FMGE practice, free beta',
    description: 'FMGE previous-year questions, a timed mock and study tools built from your own notes.',
    url: 'https://med-x-ai-eight.vercel.app',
    siteName: 'MedDrill',
    type: 'website',
  },
}

export default function LandingPage() {
  return (
    <div style={{minHeight:'100dvh',background:'#050510',color:'#F0EEFF',fontFamily:"'Inter',sans-serif",overflowX:'hidden'}}>

      {/* ── GLOBAL BG MESH ── */}
      <div style={{
        position:'fixed',inset:0,pointerEvents:'none',zIndex:0,
        background:`
          radial-gradient(ellipse 80% 50% at 50% -20%, rgba(30,64,175,0.2) 0%, transparent 60%),
          radial-gradient(ellipse 60% 40% at 80% 80%, rgba(13,148,136,0.08) 0%, transparent 50%),
          radial-gradient(ellipse 50% 30% at 20% 60%, rgba(30,64,175,0.08) 0%, transparent 50%)
        `
      }} />

      {/* ── NAVIGATION ── */}
      <nav style={{
        display:'flex',alignItems:'center',justifyContent:'space-between',
        padding:'0 clamp(16px, 5vw, 40px)',height:'calc(64px + env(safe-area-inset-top))',paddingTop:'env(safe-area-inset-top)',
        borderBottom:'1px solid rgba(255,255,255,0.06)',
        position:'sticky',top:0,
        background:'rgba(5,5,16,0.8)',backdropFilter:'blur(24px)',
        zIndex:100,position:'sticky',top:0
      }}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <div style={{
            width:32,height:32,
            background:'linear-gradient(135deg,#1E40AF,#0D9488)',
            borderRadius:9,display:'flex',alignItems:'center',justifyContent:'center',
            fontSize:'1rem',boxShadow:'0 0 20px rgba(30,64,175,0.4)'
          }}><IconStethoscope size="1em" aria-hidden="true" /></div>
          <span style={{fontFamily:"'Space Grotesk',sans-serif",fontWeight:700,fontSize:'1.1rem',letterSpacing:'-0.02em'}}>MedDrill</span>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
          <Link href="/login" className="landing-login" style={{padding:'8px 14px',borderRadius:999,fontSize:'0.875rem',fontWeight:500,color:'rgba(240,238,255,0.7)',transition:'color 0.2s',whiteSpace:'nowrap'}}>Log In</Link>
          <Link href="/signup" style={{
            padding:'9px 18px',borderRadius:999,fontSize:'0.875rem',fontWeight:600,
            background:'rgba(108,92,231,1)',color:'white',whiteSpace:'nowrap',
            boxShadow:'0 0 0 1px rgba(139,124,246,0.5), 0 4px 20px rgba(108,92,231,0.3)',
            transition:'all 0.2s',display:'inline-block'
          }}>Start Free →</Link>
        </div>
      </nav>

      {/* ══════════════════════════════════════════════
          SECTION 1 — HERO
      ══════════════════════════════════════════════ */}
      <section style={{position:'relative',zIndex:1,textAlign:'center',padding:'100px 24px 80px',display:'flex',flexDirection:'column',alignItems:'center'}}>

        {/* Social proof pill */}
        <div style={{
          display:'inline-flex',alignItems:'center',gap:8,
          padding:'6px 16px',borderRadius:999,marginBottom:32,
          background:'rgba(108,92,231,0.12)',
          border:'1px solid rgba(108,92,231,0.25)',
          fontSize:'0.8rem',fontWeight:600,color:'#A29BCC',letterSpacing:'0.04em',
          textTransform:'uppercase'
        }}>
          <span style={{width:6,height:6,borderRadius:'50%',background:'#00D2A0',display:'inline-block',}} />
          FMGE beta
        </div>

        {/* Headline */}
        <h1 style={{
          maxWidth:800,margin:'0 auto 24px',
          fontSize:'clamp(2.8rem, 6vw, 5rem)',
          fontFamily:"'Space Grotesk',sans-serif",
          fontWeight:800,lineHeight:1.05,letterSpacing:'-0.03em',
          color:'#F0EEFF'
        }}>
          Sit a timed FMGE mock{' '}
          <span style={{
            background:'linear-gradient(135deg,#3B82F6,#0D9488)',
            WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',backgroundClip:'text'
          }}>before the real one.</span>
        </h1>

        {/* Sub-headline */}
        <p style={{
          maxWidth:580,margin:'0 auto 40px',
          fontSize:'1.2rem',lineHeight:1.7,
          color:'rgba(162,155,204,0.9)',fontWeight:400
        }}>
          One minute a question, no negative marking, a pacing check as you go, and a subject-wise review when you finish. The mock covers ENT, Microbiology and Pathology for now, with more subjects on the way. You can also turn your own notes into review cards. AI answers can be wrong, so check them against your textbooks.
        </p>

        {/* FMGE beta strip */}
        <Link href="/fmge" style={{display:'inline-flex',alignItems:'center',gap:8,margin:'0 auto 22px',padding:'8px 16px',borderRadius:999,textDecoration:'none',background:'rgba(108,92,231,0.15)',border:'1px solid rgba(108,92,231,0.4)',color:'#E0DAFF',fontSize:'0.88rem',fontWeight:600}}>
          <span style={{background:'#6C5CE7',color:'#fff',borderRadius:999,padding:'2px 8px',fontSize:'0.7rem',letterSpacing:0.5}}>BETA</span>
          300-question timed mock: ENT, Micro and Patho →
        </Link>

        {/* CTAs */}
        <div style={{display:'flex',gap:16,justifyContent:'center',flexWrap:'wrap',marginBottom:20,width:'100%'}}>
          <Link href="/signup" className="btn btn-primary btn-lg" style={{width:'fit-content',background:'linear-gradient(135deg,#6C5CE7,#5A4BD1)'}}>
            <IconRocket size="1em" aria-hidden="true" /> Take the free FMGE mock
          </Link>
          <Link href="#how-it-works" className="btn btn-ghost btn-lg" style={{width:'fit-content'}}>
            See How It Works ↓
          </Link>
        </div>
        <p style={{fontSize:'0.85rem',color:'rgba(107,100,144,0.95)',marginBottom:60}}>FMGE Exam Pass: ₹999 for the first 50 students, then ₹1,500, valid until the next official FMGE. <Link href="/pricing" style={{textDecoration:'underline'}}>See the pricing page.</Link></p>

        {/* Hero Product Screenshot */}
        <div style={{
          maxWidth:1000,width:'100%',borderRadius:20,overflow:'hidden',
          border:'1px solid rgba(108,92,231,0.2)',
          boxShadow:'0 0 0 1px rgba(108,92,231,0.1), 0 20px 80px rgba(0,0,0,0.5), 0 0 60px rgba(108,92,231,0.08)',
          background:'#0F0A1A',position:'relative'
        }}>
          <div style={{
            height:36,background:'rgba(15,10,26,0.9)',borderBottom:'1px solid rgba(255,255,255,0.06)',
            display:'flex',alignItems:'center',gap:8,padding:'0 16px'
          }}>
            {['#FF5F57','#FFBD2E','#28C840'].map(c=>(
              <div key={c} style={{width:12,height:12,borderRadius:'50%',background:c}} />
            ))}
          </div>
          <Image
            src="/assets/hero-dashboard.png"
            alt="MedDrill dashboard"
            width={1000} height={580} priority
            style={{display:'block',width:'100%',height:'auto',opacity:0.95}}
          />
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          SECTION 2 — THE PAIN (Problem Agitation)
      ══════════════════════════════════════════════ */}
      <section style={{position:'relative',zIndex:1,padding:'100px 24px',background:'rgba(255,255,255,0.015)',borderTop:'1px solid rgba(255,255,255,0.04)',borderBottom:'1px solid rgba(255,255,255,0.04)'}}>          <div style={{maxWidth:1080,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:64}}>

            <div style={{
              display:'inline-block',padding:'4px 14px',borderRadius:999,marginBottom:20,
              background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.2)',
              fontSize:'0.75rem',fontWeight:700,color:'#FF6B6B',letterSpacing:'0.08em',textTransform:'uppercase'
            }}>Study workspace</div>
            <h2 style={{fontSize:'clamp(2rem,4vw,3rem)',fontWeight:800,letterSpacing:'-0.03em',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif"}}>
              Turn course notes into<br/><span style={{color:'#FF6B6B'}}>practice and review.</span>
            </h2>
            <p style={{color:'rgba(162,155,204,0.8)',fontSize:'1.1rem',maxWidth:560,margin:'0 auto',lineHeight:1.7}}>
              Medical study involves a lot of material. MedDrill gives you one place to turn course notes into practice questions and review cards.
            </p>
          </div>              {/* Study tools overview */}
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(240px,100%),1fr))',gap:1,borderRadius:20,overflow:'hidden',border:'1px solid rgba(255,255,255,0.06)'}}>
            {[
              { stat:'Practice', label:'Turn your own course materials into questions and review cards', source:'Study from your materials', color:'#FF6B6B' },
              { stat:'Review', label:'Use active recall to revisit the topics you are studying', source:'Learning tools', color:'#FDCB6E' },
              { stat:'Focus', label:'Keep your study tools together in one workspace', source:'Built for study sessions', color:'#A855F7' },
            ].map((item,i)=>(
              <div key={i} style={{
                padding:'40px 36px',
                background:'rgba(255,255,255,0.02)',
                borderRight: i<2 ? '1px solid rgba(255,255,255,0.04)' : 'none',
              }}>
                <div style={{fontSize:'clamp(2.5rem,5vw,3.5rem)',fontWeight:800,fontFamily:"'Space Grotesk',sans-serif",color:item.color,marginBottom:12,letterSpacing:'-0.04em'}}>{item.stat}</div>
                <p style={{color:'rgba(240,238,255,0.8)',fontSize:'1rem',lineHeight:1.6,marginBottom:12}}>{item.label}</p>
                <p style={{color:'rgba(107,100,144,0.7)',fontSize:'0.75rem',fontWeight:600,letterSpacing:'0.04em',textTransform:'uppercase'}}>{item.source}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          SECTION 3 — STUDY FLOW
      ══════════════════════════════════════════════ */}
      <section id="how-it-works" style={{position:'relative',zIndex:1,padding:'100px 24px'}}>
        <div style={{maxWidth:1000,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:72}}>
            <div style={{
              display:'inline-block',padding:'4px 14px',borderRadius:999,marginBottom:20,
              background:'rgba(0,210,160,0.1)',border:'1px solid rgba(0,210,160,0.2)',
              fontSize:'0.75rem',fontWeight:700,color:'#00D2A0',letterSpacing:'0.08em',textTransform:'uppercase'
            }}>How it works</div>
            <h2 style={{fontSize:'clamp(2rem,4vw,3rem)',fontWeight:800,letterSpacing:'-0.03em',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif"}}>
              Turn course notes into <span style={{background:'linear-gradient(135deg,#8B7CF6,#00D2A0)',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',backgroundClip:'text'}}>active study.</span>
            </h2>
            <p style={{color:'rgba(162,155,204,0.8)',fontSize:'1.1rem'}}>Upload a document, review the generated practice material, then study at your own pace.</p>
          </div>

          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:24,position:'relative'}}>
            {/* Connecting lines (decorative) */}
            {[
              {
                num:'01',icon:IconFile,title:'Upload Your PDF',
                desc:'Drop your course slides, notes, or other educational material you have permission to use.',
                accent:'#6C5CE7'
              },
              {
                num:'02',icon:IconZap,title:'Review generated practice',
                desc:'Create practice questions and review cards from your study material, then ask the tutor about concepts.',
                accent:'#00D2A0'
              },
              {
                num:'03',icon:IconGamepad2,title:'Study at your own pace',
                desc:'Use short practice sessions and spaced-repetition reviews to revisit course topics.',
                accent:'#FDCB6E'
              },
            ].map((step,i)=>(
              <div key={i} style={{
                padding:'36px 32px',borderRadius:20,position:'relative',
                background:`rgba(255,255,255,0.025)`,
                border:`1px solid rgba(255,255,255,0.07)`,
                transition:'all 0.2s',
              }}>
                <div style={{
                  display:'inline-flex',alignItems:'center',justifyContent:'center',
                  width:48,height:48,borderRadius:14,
                  background:`rgba(255,255,255,0.06)`,
                  border:`1px solid rgba(255,255,255,0.1)`,
                  fontSize:'1.5rem',marginBottom:24
                }}><step.icon size="1em" aria-hidden="true" /></div>
                <div style={{
                  position:'absolute',top:32,right:32,
                  fontFamily:"'Space Grotesk',sans-serif",fontSize:'3rem',fontWeight:800,
                  color:'rgba(255,255,255,0.04)',letterSpacing:'-0.05em',lineHeight:1
                }}>{step.num}</div>
                <h3 style={{fontSize:'1.25rem',fontWeight:700,marginBottom:12,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-0.02em'}}>{step.title}</h3>
                <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.7,fontSize:'0.95rem'}}>{step.desc}</p>
                <div style={{marginTop:24,height:2,borderRadius:999,background:`linear-gradient(90deg,${step.accent},transparent)`}} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          SECTION 4 — FEATURES BENTO GRID
      ══════════════════════════════════════════════ */}
      <section style={{position:'relative',zIndex:1,padding:'0 24px 100px'}}>          <div style={{maxWidth:1080,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:64}}>

            <div style={{
              display:'inline-block',padding:'4px 14px',borderRadius:999,marginBottom:20,
              background:'rgba(108,92,231,0.1)',border:'1px solid rgba(108,92,231,0.2)',
              fontSize:'0.75rem',fontWeight:700,color:'#8B7CF6',letterSpacing:'0.08em',textTransform:'uppercase'
            }}>Study tools</div>
            <h2 style={{fontSize:'clamp(2rem,4vw,3rem)',fontWeight:800,letterSpacing:'-0.03em',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif"}}>
              Practice from your own <span style={{color:'#8B7CF6'}}>course materials.</span>
            </h2>
          </div>

          <div className="responsive-grid" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:16}}>
            {/* BIG card — AI QBank */}
            <div style={{
              gridColumn:'1 / -1',padding:'44px 40px',borderRadius:20,
              background:'rgba(108,92,231,0.08)',border:'1px solid rgba(108,92,231,0.2)',
              position:'relative',overflow:'hidden',minHeight:280
            }}>
              <div className="hide-on-mobile" style={{position:'absolute',right:-20,bottom:-20,fontSize:'8rem',opacity:0.06,pointerEvents:'none'}}><IconZap size="1em" aria-hidden="true" /></div>
              <div style={{
                display:'inline-flex',alignItems:'center',gap:6,padding:'4px 12px',borderRadius:999,
                background:'rgba(108,92,231,0.2)',border:'1px solid rgba(108,92,231,0.3)',
                fontSize:'0.72rem',fontWeight:700,color:'#8B7CF6',letterSpacing:'0.06em',
                textTransform:'uppercase',marginBottom:24
              }}>From your study material</div>
              <h3 style={{fontSize:'clamp(1.5rem,3vw,2rem)',fontWeight:800,marginBottom:16,lineHeight:1.2,letterSpacing:'-0.03em',fontFamily:"'Space Grotesk',sans-serif"}}>Practice from<br/>your course materials.</h3>
              <p style={{color:'rgba(162,155,204,0.85)',lineHeight:1.75,fontSize:'1rem',maxWidth:400}}>
                Upload educational notes to generate questions and review cards. Check AI-generated answers against your course materials before relying on them.
              </p>
            </div>

            {/* PvP Battles */}
            <div style={{
              padding:'36px 32px',borderRadius:20,
              background:'rgba(253,203,110,0.06)',border:'1px solid rgba(253,203,110,0.15)',
            }}>
              <div style={{fontSize:'2.5rem',marginBottom:20}}><IconSwords size="1em" aria-hidden="true" /></div>
              <h3 style={{fontSize:'1.3rem',fontWeight:700,marginBottom:10,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-0.02em'}}>PvP Medical Duels</h3>
              <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.65,fontSize:'0.93rem'}}>
                Practice with classmates using available medical study questions.
              </p>
            </div>

            {/* Socratic AI */}
            <div style={{
              padding:'36px 32px',borderRadius:20,
              background:'rgba(0,210,160,0.06)',border:'1px solid rgba(0,210,160,0.15)',
            }}>
              <div style={{fontSize:'2.5rem',marginBottom:20}}><IconBrain size="1em" aria-hidden="true" /></div>
              <h3 style={{fontSize:'1.3rem',fontWeight:700,marginBottom:10,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-0.02em'}}>AI study tutor</h3>
              <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.65,fontSize:'0.93rem'}}>
                Ask study questions and use the tutor to work through difficult concepts. Check explanations against trusted educational sources.
              </p>
            </div>
            
            {/* Voice revision */}
            <div style={{
              padding:'36px 32px',borderRadius:20,
              background:'rgba(0,210,160,0.05)',border:'1px solid rgba(0,210,160,0.18)',
            }}>
              <div style={{fontSize:'2.5rem',marginBottom:20}}><IconMic size="1em" aria-hidden="true" /></div>
              <h3 style={{fontSize:'1.3rem',fontWeight:700,marginBottom:10,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-0.02em'}}>Talk to Drilly</h3>
              <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.65,fontSize:'0.93rem'}}>
                Too tired to read? Drilly speaks your weak-spot questions, you answer out loud, hands free. Educational only — check answers against trusted sources.
              </p>
            </div>

            {/* Daily Streaks */}
            <div style={{
              padding:'36px 32px',borderRadius:20,
              background:'rgba(255,107,107,0.06)',border:'1px solid rgba(255,107,107,0.15)',
            }}>
              <div style={{fontSize:'2.5rem',marginBottom:20}}><IconFlame size="1em" aria-hidden="true" /></div>
              <h3 style={{fontSize:'1.3rem',fontWeight:700,marginBottom:10,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-0.02em'}}>Keep a study streak</h3>
              <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.65,fontSize:'0.93rem'}}>Track study sessions and build a routine at a pace that works for you.</p>
            </div>

            {/* IMG Track */}
            <div style={{
              gridColumn:'1 / -1',padding:'36px 40px',borderRadius:20,
              background:'rgba(255,255,255,0.025)',border:'1px solid rgba(255,255,255,0.07)',
              display:'flex',alignItems:'center',gap:32,flexWrap:'wrap'
            }}>
              <div style={{flex:1,minWidth:200}}>
                <div style={{
                  display:'inline-flex',alignItems:'center',gap:6,padding:'4px 12px',borderRadius:999,marginBottom:16,
                  background:'rgba(0,210,160,0.1)',border:'1px solid rgba(0,210,160,0.2)',
                  fontSize:'0.72rem',fontWeight:700,color:'#00D2A0',letterSpacing:'0.06em',textTransform:'uppercase'
                }}>Pre-Built Tracks</div>
                <h3 style={{fontSize:'1.3rem',fontWeight:700,marginBottom:10,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-0.02em'}}>Study tracks</h3>
                <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.65,fontSize:'0.93rem'}}>Explore available study topics, or bring your own educational notes. Check each track&apos;s content against your trusted course material.</p>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:10,flexShrink:0}}>
                {[
                  {label:'ENT previous-year questions',tag:'FMGE',color:'#FF6B6B'},
                  {label:'Microbiology previous-year questions',tag:'FMGE',color:'#00D2A0'},
                  {label:'Pathology previous-year questions',tag:'FMGE',color:'#8B7CF6'},
                ].map((t,i)=>(
                  <div key={i} style={{
                    display:'flex',alignItems:'center',gap:12,padding:'10px 16px',borderRadius:12,
                    background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.07)'
                  }}>
                    <div style={{width:8,height:8,borderRadius:'50%',background:t.color,flexShrink:0}} />
                    <span style={{fontSize:'0.88rem',fontWeight:600,color:'rgba(240,238,255,0.9)'}}>{t.label}</span>
                    <span style={{fontSize:'0.72rem',color:'rgba(107,100,144,0.7)',marginLeft:'auto',flexShrink:0,fontWeight:600,letterSpacing:'0.03em'}}>{t.tag}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          SECTION 5 — US VS THEM (Expanded)
      ══════════════════════════════════════════════ */}
      <section style={{position:'relative',zIndex:1,padding:'100px 24px',background:'rgba(255,255,255,0.015)',borderTop:'1px solid rgba(255,255,255,0.04)',borderBottom:'1px solid rgba(255,255,255,0.04)'}}>
        <div style={{maxWidth:1080,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:64}}>
            <div style={{
              display:'inline-block',padding:'4px 14px',borderRadius:999,marginBottom:20,
              background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.2)',
              fontSize:'0.75rem',fontWeight:700,color:'#FF6B6B',letterSpacing:'0.08em',textTransform:'uppercase'
            }}>Use MedDrill alongside your curriculum</div>
            <h2 style={{fontSize:'clamp(2rem,4vw,3rem)',fontWeight:800,letterSpacing:'-0.03em',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif"}}>
              A study workspace built around<br/><span style={{color:'#FF6B6B'}}>your course materials.</span>
            </h2>
            <p style={{color:'rgba(162,155,204,0.8)',fontSize:'1.05rem',maxWidth:520,margin:'0 auto'}}>Use MedDrill alongside your official curriculum and trusted learning resources.</p>
          </div>

          <div style={{borderRadius:20,border:'1px solid rgba(255,255,255,0.07)',boxShadow:'0 40px 100px rgba(0,0,0,0.4)',overflowX:'auto'}}>
            <table style={{width:'100%',minWidth:'800px',borderCollapse:'collapse'}}>
              <thead>
                <tr style={{background:'rgba(0,0,0,0.3)'}}>
                  <th style={{padding:'20px 28px',textAlign:'left',fontFamily:"'Space Grotesk',sans-serif",fontWeight:600,fontSize:'0.85rem',color:'rgba(162,155,204,0.7)',letterSpacing:'0.04em',textTransform:'uppercase',width:'30%',borderBottom:'1px solid rgba(255,255,255,0.05)'}}>Feature</th>
                  <th style={{padding:'20px 28px',textAlign:'left',fontWeight:600,fontSize:'0.9rem',color:'#FF6B6B',borderBottom:'1px solid rgba(255,255,255,0.05)',width:'35%',borderRight:'1px solid rgba(255,255,255,0.04)'}}>UWorld / BnB / Anki</th>
                  <th style={{padding:'20px 28px',textAlign:'left',fontWeight:700,fontSize:'1rem',color:'#00D2A0',borderBottom:'1px solid rgba(255,255,255,0.05)',width:'35%',background:'rgba(0,210,160,0.04)'}}><IconRocket size="1em" aria-hidden="true" /> MedDrill</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Study material', 'Use each resource’s provided content', 'Upload educational notes you have the right to use'],
                  ['Review cards', 'Create or source your own cards', 'Generate review cards from uploaded study materials'],
                  ['Practice', 'Use the exercises provided by each resource', 'Practice with generated questions; verify answers with trusted sources'],
                  ['Exam interface simulation', 'Depends on the platform', 'Practice in a study interface; not an official exam simulator'],
                  ['Time to study a module', 'Varies by learner and material', 'Study at your own pace'],
                ].map(([feature, them, us], i)=>(
                  <tr key={i} style={{
                    borderBottom: i<4 ? '1px solid rgba(255,255,255,0.03)' : 'none',
                    background: i%2===0 ? 'transparent' : 'rgba(255,255,255,0.01)',
                  }}>
                    <td style={{padding:'18px 28px',fontSize:'0.95rem',fontWeight:600,color:'rgba(240,238,255,0.85)'}}>{feature}</td>
                    <td style={{padding:'18px 28px',fontSize:'0.93rem',color:'rgba(162,155,204,0.65)',borderRight:'1px solid rgba(255,255,255,0.04)'}}>{them}</td>
                    <td style={{padding:'18px 28px',fontSize:'0.95rem',color:'#00F5BA',fontWeight:600,background:'rgba(0,210,160,0.03)'}}>{us}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          SECTION 6 — STUDY WORKFLOW
      ══════════════════════════════════════════════ */}
      <section style={{position:'relative',zIndex:1,padding:'100px 24px'}}>          <div style={{maxWidth:1080,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:64}}>

            <div style={{
              display:'inline-block',padding:'4px 14px',borderRadius:999,marginBottom:20,
              background:'rgba(253,203,110,0.1)',border:'1px solid rgba(253,203,110,0.2)',
              fontSize:'0.75rem',fontWeight:700,color:'#FDCB6E',letterSpacing:'0.08em',textTransform:'uppercase'
            }}>How it works</div>
            <h2 style={{fontSize:'clamp(2rem,4vw,3rem)',fontWeight:800,letterSpacing:'-0.03em',fontFamily:"'Space Grotesk',sans-serif"}}>
              Study with your own material.<br/>Check answers with trusted sources.
            </h2>
          </div>

          {/* Stats bar */}
          <div style={{
            display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(160px,100%),1fr))',gap:1,
            border:'1px solid rgba(255,255,255,0.06)',borderRadius:16,overflow:'hidden',
            marginBottom:48
          }}>
            {[
              {val:'PDFs',label:'Upload course materials'},
              {val:'QBank',label:'Practice generated questions'},
              {val:'Cards',label:'Review study cards'},
              {val:'Tutor',label:'Ask about topics'},
            ].map((s,i)=>(
              <div key={i} style={{
                padding:'28px 24px',textAlign:'center',
                background:'rgba(255,255,255,0.02)',
                borderRight: i<3 ? '1px solid rgba(255,255,255,0.04)' : 'none',
              }}>
                <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:'2.2rem',fontWeight:800,color:'#F0EEFF',letterSpacing:'-0.04em',marginBottom:6}}>{s.val}</div>
                <div style={{fontSize:'0.8rem',color:'rgba(107,100,144,0.8)',fontWeight:600,letterSpacing:'0.04em',textTransform:'uppercase'}}>{s.label}</div>
              </div>
            ))}
          </div>              {/* Study workflow overview */}            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',gap:20}}>
            <div style={{gridColumn:'1 / -1',padding:'32px',borderRadius:20,background:'rgba(255,255,255,0.025)',border:'1px solid rgba(255,255,255,0.07)'}}>
              <h3 style={{fontSize:'1.3rem',fontWeight:700,marginBottom:12,fontFamily:"'Space Grotesk',sans-serif"}}>Study with your own material</h3>
              <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.75,fontSize:'0.97rem',maxWidth:700}}>
                Upload course notes to create practice questions and review cards, then use the tutor to work through concepts. Generated study content can be wrong, so check it against your trusted course materials.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          SECTION 7 — PLAN INFORMATION
      ══════════════════════════════════════════════ */}
      <section style={{position:'relative',zIndex:1,padding:'0 24px 100px'}}>
        <div style={{maxWidth:900,margin:'0 auto'}}>
          <div style={{
            borderRadius:24,overflow:'hidden',
            border:'1px solid rgba(108,92,231,0.25)',
            background:'rgba(108,92,231,0.06)',
            boxShadow:'0 0 80px rgba(108,92,231,0.08)',
            padding:'60px 56px',
            position:'relative'
          }}>
            <div style={{position:'absolute',inset:0,background:'radial-gradient(ellipse 60% 80% at 80% 50%, rgba(108,92,231,0.1) 0%, transparent 60%)',pointerEvents:'none'}} />

            <div style={{position:'relative',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:40}}>
              <div style={{flex:1,minWidth:280}}>
                <div style={{
                  display:'inline-block',padding:'4px 14px',borderRadius:999,marginBottom:20,
                  background:'rgba(108,92,231,0.2)',border:'1px solid rgba(108,92,231,0.3)',
                  fontSize:'0.75rem',fontWeight:700,color:'#8B7CF6',letterSpacing:'0.08em',textTransform:'uppercase'
                }}>Study tools</div>
                <h2 style={{fontSize:'clamp(1.8rem,3.5vw,2.5rem)',fontWeight:800,letterSpacing:'-0.03em',fontFamily:"'Space Grotesk',sans-serif",marginBottom:16,lineHeight:1.2}}>
                  Add a focused<br/><span style={{color:'#8B7CF6'}}>study workspace.</span>
                </h2>
                <p style={{color:'rgba(162,155,204,0.8)',lineHeight:1.7,fontSize:'1rem'}}>
                  Create practice questions and review cards from your course materials, then revisit concepts with the AI tutor. Check the pricing page for current plan prices and whether checkout is available.
                </p>
              </div>
              <div style={{flexShrink:0,textAlign:'center'}}>
                <div style={{fontSize:'0.85rem',color:'rgba(107,100,144,0.7)',fontWeight:600,letterSpacing:'0.04em',textTransform:'uppercase',marginBottom:8}}>Study tools</div>
                <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:'2.4rem',fontWeight:800,color:'#F0EEFF',letterSpacing:'-0.05em',lineHeight:1}}>QBank + cards</div>
                <div style={{fontSize:'0.85rem',color:'rgba(107,100,144,0.7)',marginBottom:24}}>From your own study material</div>
                <Link href="/pricing" style={{
                  display:'inline-flex',alignItems:'center',gap:8,
                  padding:'14px 28px',borderRadius:999,
                  background:'linear-gradient(135deg,#6C5CE7,#5A4BD1)',
                  color:'white',fontWeight:700,fontSize:'0.95rem',
                  boxShadow:'0 0 0 1px rgba(139,124,246,0.4), 0 6px 30px rgba(108,92,231,0.4)',
                }}>
                  View plan availability →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          SECTION 8 — SIGNUP + FAQ
      ══════════════════════════════════════════════ */}
      <section style={{position:'relative',zIndex:1,padding:'100px 24px 80px',textAlign:'center',borderTop:'1px solid rgba(255,255,255,0.04)'}}>
        <div style={{position:'absolute',inset:0,background:'radial-gradient(ellipse 70% 50% at 50% 100%, rgba(108,92,231,0.1) 0%, transparent 60%)',pointerEvents:'none'}} />

        <div style={{position:'relative',maxWidth:680,margin:'0 auto'}}>
          <Image
            src="/mascots/master.png" alt="Drilly — Your AI Study Companion"
            width={80} height={80}
            style={{
              margin:'0 auto 28px',display:'block',
              WebkitMaskImage:'radial-gradient(circle,black 50%,transparent 70%)',
              maskImage:'radial-gradient(circle,black 50%,transparent 70%)',
              filter:'drop-shadow(0 0 24px rgba(108,92,231,0.7))',
}}
          />
          <h2 style={{fontSize:'clamp(2.2rem,5vw,3.5rem)',fontWeight:800,letterSpacing:'-0.04em',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif",lineHeight:1.1}}>
            Make your next study<br/><span style={{background:'linear-gradient(135deg,#8B7CF6,#00D2A0)',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',backgroundClip:'text'}}>session more active.</span>
          </h2>
          <p style={{color:'rgba(162,155,204,0.8)',marginBottom:40,fontSize:'1.15rem',lineHeight:1.7}}>
            Create an account to explore the study tools. Check the pricing page for current plan and availability details.
          </p>

          <Link href="/signup" className="btn btn-primary btn-lg" style={{
            boxShadow:'0 0 0 1px rgba(139,124,246,0.5), 0 12px 0 rgba(90,75,209,1)',
            marginBottom:20,width:'fit-content',margin:'0 auto 20px',animationDelay:'0.3s'
          }}>
            <IconGraduationCap size="1em" aria-hidden="true" /> Start Your Free Track →
          </Link>
          <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:20,flexWrap:'wrap',marginBottom:72}}>
            {['Study from your course materials','Review with generated cards','Check AI responses against trusted sources'].map(item=>(
              <span key={item} style={{fontSize:'0.85rem',fontWeight:600,color:'rgba(0,210,160,0.8)'}}>{item}</span>
            ))}
          </div>

          {/* FAQ */}
          <div style={{textAlign:'left',borderTop:'1px solid rgba(255,255,255,0.06)',paddingTop:60}}>
            <h3 style={{textAlign:'center',fontSize:'1.5rem',fontWeight:700,marginBottom:32,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-0.02em'}}>Frequently Asked Questions</h3>
            <div style={{display:'flex',flexDirection:'column',gap:0}}>
              {[
                {
                  q:'Can I upload patient cases or identifiable information?',
                  a:'No. Do not upload patient cases, identifiable health information, or confidential material. Use educational notes and materials you have permission to process.'
                },
                {
                  q:'Does MedDrill replace my official course or exam resources?',
                  a:'No. MedDrill is a supplementary study tool, not an official exam resource. Use your course materials and trusted references to check generated questions and explanations.'
                },
                {
                  q:'Can I use this for PLAB, NEET-PG, or other exams?',
                  a:'Yes. Because you upload YOUR OWN material, MedDrill works for any medical exam. The AI generates questions based on your specific PDF content, not a fixed curriculum.'
                },
                {
                  q:'Are AI-generated questions always correct?',
                  a:'No. AI-generated questions and explanations may contain errors or omissions. Check answers against your educational materials and trusted sources. They are not clinical advice.'
                },
              ].map((faq,i)=>(
                <div key={i} style={{borderBottom:'1px solid rgba(255,255,255,0.05)',padding:'24px 0'}}>
                  <div style={{fontSize:'0.97rem',fontWeight:700,color:'rgba(240,238,255,0.9)',marginBottom:10,fontFamily:"'Space Grotesk',sans-serif"}}>{faq.q}</div>
                  <p style={{fontSize:'0.92rem',color:'rgba(162,155,204,0.75)',lineHeight:1.75}}>{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer style={{
        borderTop:'1px solid rgba(255,255,255,0.05)',
        padding:'32px 40px',
        display:'flex',alignItems:'center',justifyContent:'space-between',
        flexWrap:'wrap',gap:16,
        color:'rgba(107,100,144,0.7)',fontSize:'0.83rem',position:'relative',zIndex:1
      }}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <div style={{width:24,height:24,background:'linear-gradient(135deg,#6C5CE7,#00D2A0)',borderRadius:7,display:'flex',alignItems:'center',justifyContent:'center',fontSize:'0.7rem'}}><IconStethoscope size="1em" aria-hidden="true" /></div>
          <span style={{fontWeight:600,color:'rgba(162,155,204,0.6)'}}>MedDrill</span>
        </div>
        <div>© 2026 · Educational use only · Not for diagnosis or treatment.</div>
        <nav aria-label="Legal and account" style={{display:'flex',gap:20,flexWrap:'wrap'}}>
          <Link href="/pricing" style={{color:'rgba(107,100,144,0.7)',transition:'color 0.2s'}}>Pricing</Link>
          <Link href="/privacy" style={{color:'rgba(107,100,144,0.7)',transition:'color 0.2s'}}>Privacy</Link>
          <Link href="/terms" style={{color:'rgba(107,100,144,0.7)',transition:'color 0.2s'}}>Terms</Link>
          <Link href="/support" style={{color:'rgba(107,100,144,0.7)',transition:'color 0.2s'}}>Support</Link>
          <Link href="/login" style={{color:'rgba(107,100,144,0.7)',transition:'color 0.2s'}}>Log In</Link>
          <Link href="/signup" style={{color:'rgba(107,100,144,0.7)',transition:'color 0.2s'}}>Sign Up</Link>
        </nav>
      </footer>

    </div>
  )
}
