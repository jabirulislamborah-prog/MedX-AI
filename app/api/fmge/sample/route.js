import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { recordStudyAttempt } from '@/lib/coach/record'
import { FMGE_POOL } from '@/lib/fmge/bank'
import { samplePool } from '@/lib/fmge/sample'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'private, no-store' }

async function requireUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

// Five questions for the first session. Answer keys stay on the server.
export async function GET(request) {
  const limited = await apiLimiter(request)
  if (limited) return limited
  if (!(await requireUser())) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const subject = new URL(request.url).searchParams.get('subject')
  const questions = samplePool(FMGE_POOL, subject).map(({ id, subject: name, question, options }) => ({ id, subject: name, question, options }))
  if (!questions.length) return Response.json({ error: 'No questions are ready yet.' }, { status: 503 })
  return Response.json({ questions }, { headers: NO_STORE })
}

export async function POST(request) {
  const limited = await apiLimiter(request)
  if (limited) return limited
  const user = await requireUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const item = FMGE_POOL.find((entry) => entry.id === body?.id)
  if (!item || !item.options.some((option) => option.id === body.selected)) {
    return Response.json({ error: 'That answer could not be checked.' }, { status: 400 })
  }
  const isCorrect = body.selected === item.correct
  await recordStudyAttempt(createAdminClient(), {
    userId: user.id,
    source: 'simulate',
    subject: item.subject,
    topic: item.topic,
    exam: 'FMGE',
    questionKey: `fmge-${item.id}`,
    isCorrect,
    timeTakenMs: Math.max(0, Math.min(600000, Number(body.time_taken_ms) || 0)),
  })
  return Response.json({ is_correct: isCorrect, correct: item.correct, explanation: item.explanation }, { headers: NO_STORE })
}
