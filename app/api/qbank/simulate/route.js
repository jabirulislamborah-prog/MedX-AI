import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { recordStudyAttempt } from '@/lib/coach/record'
import { SIMULATE_QUESTIONS } from '@/lib/data/simulate'

export const dynamic = 'force-dynamic'

const MAX_ANSWERS = 60

// Record a finished simulator block. Answers are graded here against the bank's
// key, so the coach remembers what was actually right regardless of what the
// browser reported.
export async function POST(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  let body
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "That didn't go through. Refresh the page and try again." }, { status: 400 })
  }

  const submitted = Array.isArray(body?.answers) ? body.answers.slice(0, MAX_ANSWERS) : null
  if (!submitted || submitted.length === 0) {
    return Response.json({ error: 'No answers to record' }, { status: 400 })
  }

  const byId = new Map(SIMULATE_QUESTIONS.map((question) => [question.id, question]))
  const admin = createAdminClient()
  let correct = 0
  let graded = 0

  const records = []
  for (const answer of submitted) {
    const id = Number(answer?.question_id)
    const question = byId.get(id)
    if (!question) continue
    const selected = typeof answer?.selected_option_id === 'string'
      ? answer.selected_option_id.trim().toUpperCase()
      : ''
    if (!question.options.some((option) => option.label === selected)) continue

    const isCorrect = question.correct === selected
    graded += 1
    if (isCorrect) correct += 1
    records.push(recordStudyAttempt(admin, {
      userId: user.id,
      source: 'simulate',
      subject: question.subject,
      topic: question.category,
      exam: question.exam,
      questionKey: `simulate-${question.id}`,
      isCorrect,
      timeTakenMs: 0,
    }))
  }

  if (graded === 0) {
    return Response.json({ error: 'No valid answers to record' }, { status: 400 })
  }

  const results = await Promise.all(records)
  const recorded = results.filter((result) => result.ok).length

  return Response.json(
    { graded, correct, recorded },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
