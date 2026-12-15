'use client'
import { Check as IconCheck } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

const PLANS = [
  {
    id:'free', name:'Free', price:'Free', period:'limited access',
    tag:'', color:'#64748B',
    features:['Up to 5 study-material uploads per month','1 AI-processed document; 10 MB and 15,000 extracted characters','20 tutor replies per month; 2,000 characters per message'],
    cta:'Create a free account', primary:false,
  },
  {
    id:'pro', name:'Pro', price:'₹399', period:'per month · planned',
    tag:'Checkout unavailable', color:'#3B82F6',
    features:['Up to 20 study-material uploads per month; 10 AI-processed documents','Files up to 25 MB and 75,000 extracted characters','300 tutor replies per month; 4,000 characters per message'],
    cta:'Paid checkout unavailable', primary:true,
  },
  {
    id:'all-access', name:'Curated All-Access', price:'Price to be set later', period:'pending rights review',
    tag:'Not available yet', color:'#10B981',
    features:['Everything in Pro','Curated notes, high-yield questions, PYQs and papers','Only owned or licensed content that passes medical review'],
    cta:'Not available for purchase', primary:false,
  },
]

export default function PricingPage() {
  const router = useRouter()

  function handleSubscribe(planId) {
    if (planId !== 'free') return
    router.push('/signup')
  }

  return (
    <div style={{minHeight:'100dvh',background:'#0F172A',color:'#F8FAFC',padding:'80px 24px'}}>
      <div className="container" style={{maxWidth:1100,margin:'0 auto'}}>
        <div style={{textAlign:'center',marginBottom:40}}>
          <span className="badge badge-primary" style={{marginBottom:16,display:'inline-flex'}}>Pricing</span>
          <h1 style={{marginBottom:16}}>Simple, <span className="text-gradient">honest pricing</span></h1>
          <p style={{color:'#94A3B8',fontSize:'1.1rem',maxWidth:560,margin:'0 auto'}}>
            Start with the free monthly allowance. Card checkout is off for now; the FMGE Exam Pass is paid by UPI. Curated All-Access has no price while content rights are reviewed.
          </p>
        </div>
        
        <div className="card" style={{border:'2px solid #F59E0B',background:'rgba(245,158,11,0.08)',padding:32,margin:'0 auto 40px',maxWidth:760}}>
          <div style={{fontSize:'0.85rem',color:'#F59E0B',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:8}}>FMGE Exam Pass</div>
          <div style={{display:'flex',alignItems:'baseline',gap:10,flexWrap:'wrap',marginBottom:6}}>
            <span style={{fontFamily:"'Space Grotesk',sans-serif",fontWeight:700,fontSize:'2.8rem',color:'#F59E0B'}}>₹999</span>
            <span style={{color:'#64748B',textDecoration:'line-through'}}>₹1,500</span>
            <span style={{color:'#94A3B8'}}>one-time, until your next FMGE</span>
          </div>
          <p style={{color:'#F59E0B',fontSize:'0.85rem',fontWeight:600,marginBottom:16}}>Early-bird price for the first 50 students, until 31 December. ₹1,500 after that.</p>
          <p style={{color:'#CBD5E1',fontSize:'0.95rem',marginBottom:12}}>One payment covers you until the next official FMGE date. FMGE now runs three times a year, so you pay for one exam, not a year-long plan.</p>
          <ul style={{color:'#CBD5E1',fontSize:'0.9rem',paddingLeft:20,display:'flex',flexDirection:'column',gap:6,marginBottom:20}}>
            <li>Pro limits: 20 uploads, 10 AI documents and 300 tutor replies a month, bigger files.</li>
            <li>If NBEMS moves the exam date, your pass moves with it.</li>
            <li>Didn&apos;t clear? Send us your result and your pass carries over to the next session free.</li>
          </ul>
          <ol style={{color:'#94A3B8',fontSize:'0.9rem',paddingLeft:20,display:'flex',flexDirection:'column',gap:6,marginBottom:20}}>
            <li><Link href="/signup" style={{color:'#60A5FA'}}>Create a free account</Link> if you don&apos;t have one.</li>
            <li>Pay by UPI to <strong style={{color:'#F8FAFC',userSelect:'all'}}>iamjabirul-4@okicici</strong>.</li>
            <li>Put your MedDrill account email in the payment note.</li>
            <li>We upgrade your account within 24 hours.</li>
          </ol>
          <a href="upi://pay?pa=iamjabirul-4@okicici&pn=MedDrill&am=999&cu=INR&tn=MedDrill%20FMGE%20Exam%20Pass" style={{display:'inline-block',padding:'14px 24px',borderRadius:14,background:'#F59E0B',color:'#0F172A',fontWeight:700,textDecoration:'none'}}>Pay ₹999 with a UPI app</a>
          <p style={{color:'#64748B',fontSize:'0.8rem',marginTop:10}}>The button opens a UPI app on phones. On a computer, pay to the UPI ID above. After 31 December or the first 50 passes, pay ₹1,500.</p>
        </div>

        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',gap:24,margin:'0 auto'}}>
          {PLANS.map(p=>(
              <div key={p.id} className="card" style={{border:`2px solid ${p.primary?p.color:'#334155'}`,padding:32,position:'relative',background:p.primary?'rgba(30,64,175,0.08)':'#1E293B',height:'100%',display:'flex',flexDirection:'column'}}>
              {p.tag&&<div style={{position:'absolute',top:-12,left:'50%',transform:'translateX(-50%)',background:p.color,color:p.primary?'white':'#0F172A',padding:'4px 16px',borderRadius:20,fontSize:'0.75rem',fontWeight:700,whiteSpace:'nowrap'}}>{p.tag}</div>}
              <div style={{marginBottom:24}}>
                <div style={{fontSize:'0.85rem',color:'#94A3B8',marginBottom:8,textTransform:'uppercase',letterSpacing:'0.05em'}}>{p.name}</div>
                <div style={{display:'flex',alignItems:'baseline',gap:4}}>
                  <span style={{fontFamily:"'Space Grotesk',sans-serif",fontWeight:700,fontSize:'2.8rem',color:p.color}}>{p.price}</span>
                  <span style={{color:'#64748B'}}>{p.period}</span>
                </div>
              </div>
              <div style={{marginBottom:32,display:'flex',flexDirection:'column',gap:10,flexGrow:1}}>
                {p.features.map(f=>(
                  <div key={f} style={{display:'flex',gap:10,fontSize:'0.88rem'}}>
                    <span style={{color:p.color,flexShrink:0}}><IconCheck size="1em" aria-hidden="true" /></span>
                    <span style={{color:'#94A3B8'}}>{f}</span>
                  </div>
                ))}
              </div>
              
              <button 
                onClick={() => handleSubscribe(p.id)} 
                disabled={p.id !== 'free'}
                style={{
                  width: '100%', padding: '16px', borderRadius: 14, border: 'none',
                  background: p.primary ? '#3B82F6' : 'transparent',
                  color: p.primary ? 'white' : '#94A3B8',
                  fontSize: '1rem', fontWeight: 600,
                  cursor: p.id === 'free' ? 'pointer' : 'not-allowed',
                  transition: 'all 0.2s'
                }}
              >
                {p.cta}
              </button>
            </div>
          ))}
        </div>

        <div style={{textAlign:'center',marginTop:64,color:'#94A3B8'}}>
          <p style={{fontWeight:600,marginBottom:8}}>Card checkout isn&apos;t available yet. The FMGE Exam Pass above is the only paid option.</p>
          <p style={{fontSize:'0.88rem',maxWidth:620,margin:'0 auto'}}>Study only with files you are allowed to use. A browser cannot reliably block screenshots or external recording. Create a free account to explore the current tools, and read the <Link href="/terms" style={{color:'#60A5FA'}}>terms</Link> or visit <Link href="/support" style={{color:'#60A5FA'}}>support</Link>.</p>
        </div>

        <div style={{display:'flex',justifyContent:'center',alignItems:'center',gap:16,flexWrap:'wrap',marginTop:48}}>
          <Link href="/terms" style={{color:'#3B82F6',fontSize:'0.9rem'}}>Payment terms</Link>
          <Link href="/dashboard" style={{color:'#3B82F6',fontSize:'0.9rem'}}>← Back to Dashboard</Link>
        </div>
      </div>
    </div>
  )
}
