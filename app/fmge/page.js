import Link from 'next/link'
import { redirect } from 'next/navigation'
import Sidebar from '@/components/layout/Sidebar'
import { createClient } from '@/lib/supabase/server'
import { FMGE_POOL, FMGE_SUBJECTS } from '@/lib/fmge/bank'
import { PAPER_SIZE } from '@/lib/fmge/paper'

export const metadata = {
  title: 'FMGE Prep | MedX AI',
  description: 'FMGE mock exams, PYQ practice and the problems that trip up foreign medical graduates.',
}

// Each card is a problem the research surfaced, the number behind it, and the
// part of the app that answers it. Nothing here claims more than the app does.
const PROBLEMS = [
  {
    title: 'Most candidates fail',
    evidence: 'Pass rate was 12.78% in June 2026 and about 23.9% in December 2025. Freshers appearing for the first time passed at over 35% in June 2026.',
    answer: 'Full-length timed mock scored against the 150/300 pass line, with a per-subject breakdown.',
    href: '/fmge/mock',
    cta: 'Start a full mock',
  },
  {
    title: 'Only 60 seconds per question',
    evidence: '300 one-mark questions in about 300 minutes (60 seconds each), with no negative marking, so an unpaced attempt runs out of time.',
    answer: 'The mock timer shows whether you are on pace, and every question records its time for the coach.',
    href: '/fmge/mock',
    cta: 'Practise pacing',
  },
  {
    title: 'Format changes arrive late',
    evidence: 'June 2026 added video-based clinical questions that candidates say were announced with little notice.',
    answer: 'Not built yet. Video and image questions need licensed media; the mock is text-only for now.',
    href: null,
    cta: null,
  },
  {
    title: 'Previous papers are recall-based',
    evidence: 'NBEMS does not publish the official paper, so prep banks are reconstructed from memory. Treat them as approximations.',
    answer: 'Every PYQ question carries its source label and explanation, so you learn the reasoning, not just the key.',
    href: '/curated',
    cta: 'Browse FMGE PYQ banks',
  },
  {
    title: 'Clinical subjects carry most marks',
    evidence: 'Clinical subjects carry about two-thirds of the marks, according to the prep sources we checked.',
    answer: 'Weak spots from every drill feed the AI coach, which tells you what to revise next.',
    href: '/dashboard',
    cta: 'See your weak spots',
  },
]

const SOURCES = [
  ['FMGE June 2026 pass rate and controversy', 'https://news.careers360.com/health-ministry-anupriya-patel-explains-fmge-june-2026-question-setting-prodess-facilities-pass-percentage-in-lok-sabha-nbems'],
  ['Video-based questions and expert panel', 'https://news.careers360.com/fmge-june-2026-controversy-nbems-expert-committee-review-paper-difficulty-video-based-questions-answer-key'],
  ['FMGE December 2025 results', 'https://medicaldialogues.in/news/education/medical-admissions/only-10264-candidates-clear-fmge-december-2025-over-77-percent-fail-screening-test-163962'],
  ['FMGE exam pattern', 'https://news.careers360.com/fmge-exam-pattern'],
]

export default async function FmgeHubPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/fmge')

  const size = Math.min(PAPER_SIZE, FMGE_POOL.length)

  return (
    <div style={{ display: 'flex', minHeight: '100dvh', background: '#0F0A1A', color: '#F4F1FF', fontFamily: "'Inter',sans-serif" }}>
      <Sidebar />
      <main style={{ flex: 1, padding: '28px 24px', maxWidth: 1000, margin: '0 auto', width: '100%' }}>
        <div style={{ fontSize: '0.8rem', color: '#A29BCC', letterSpacing: 1, textTransform: 'uppercase' }}>FMGE · MCI screening test</div>
        <h1 style={{ fontSize: '2.2rem', fontWeight: 800, margin: '6px 0 10px', fontFamily: "'Space Grotesk',sans-serif" }}>
          Pass the FMGE on the first attempt
        </h1>
        <p style={{ color: '#A29BCC', lineHeight: 1.6, maxWidth: 680 }}>
          Built around what makes candidates fail: pacing, late format changes, recall-only papers and weak clinical subjects.
          Pass mark is 150 out of 300, with no negative marking.
        </p>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '22px 0 8px' }}>
          <Link href="/fmge/mock" style={cta('#6C5CE7')}>Start full-length mock ({size} Qs)</Link>
          <Link href="/curated" style={cta('rgba(255,255,255,0.08)')}>Browse FMGE PYQ banks ({FMGE_POOL.length} Qs)</Link>
        </div>
        <p style={{ color: '#8C84B5', fontSize: '0.82rem', marginBottom: 26 }}>
          Mock questions come from {FMGE_SUBJECTS.join(', ')} PYQs for now. Other subjects are being added, so this is not yet a full-syllabus paper.
        </p>

        <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 12 }}>The problems, and what the app does about each</h2>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {PROBLEMS.map((p) => (
            <div key={p.title} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: '1rem' }}>{p.title}</div>
              <div style={{ color: '#C4BEE8', fontSize: '0.88rem', lineHeight: 1.5 }}><b style={{ color: '#F4F1FF' }}>The problem:</b> {p.evidence}</div>
              <div style={{ color: '#C4BEE8', fontSize: '0.88rem', lineHeight: 1.5 }}><b style={{ color: '#F4F1FF' }}>Here:</b> {p.answer}</div>
              {p.href && <Link href={p.href} style={{ marginTop: 'auto', color: '#A78BFA', fontWeight: 700, fontSize: '0.88rem' }}>{p.cta} →</Link>}
            </div>
          ))}
        </div>

        <h2 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '28px 0 10px' }}>Sources</h2>
        <ul style={{ color: '#A29BCC', fontSize: '0.85rem', lineHeight: 1.8, paddingLeft: 18 }}>
          {SOURCES.map(([label, url]) => (
            <li key={url}><a href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#A78BFA' }}>{label}</a></li>
          ))}
        </ul>
        <p style={{ color: '#8C84B5', fontSize: '0.78rem', marginTop: 8 }}>
          Pass-rate figures vary by source and by how the denominator is counted. Check NBEMS (natboard.edu.in) for official numbers.
        </p>
      </main>
    </div>
  )
}

function cta(bg) {
  return {
    background: bg, color: '#fff', textDecoration: 'none', borderRadius: 12, padding: '12px 18px', fontWeight: 700, fontSize: '0.95rem',
  }
}
