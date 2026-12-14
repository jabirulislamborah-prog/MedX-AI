import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { validateNumber } from '@/lib/security/validation'
import { recordStudyAttempt } from '@/lib/coach/record'
import { QBANK_QUESTIONS } from '@/lib/data/qbank'

export const dynamic = 'force-dynamic'

// Grade one bundled-QBank answer against the stored key and remember it.
//
// The bundled bank ships its key to the browser for instant feedback, so the
// client must never be the source of truth for what was remembered: this route
// re-grades the answer server-side and records only its own result.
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

  const idCheck = validateNumber(body?.question_id, { min: 1, max: 1000000, name: 'Question ID' })
  if (!idCheck.valid) return Response.json({ error: idCheck.error }, { status: 400 })

  const selected = typeof body?.selected_option_id === 'string' ? body.selected_option_id.trim() : ''
  if (!selected || selected.length > 10) {
    return Response.json({ error: 'Invalid answer option' }, { status: 400 })
  }

  let timeTaken = 0
  if (body?.time_taken_ms !== undefined) {
    const timeCheck = validateNumber(body.time_taken_ms, { min: 0, max: 600000, name: 'Time' })
    if (!timeCheck.valid) return Response.json({ error: timeCheck.error }, { status: 400 })
    timeTaken = timeCheck.sanitized
  }

  const question = QBANK_QUESTIONS.find((item) => item.id === idCheck.sanitized)
  if (!question) return Response.json({ error: 'Question not found' }, { status: 404 })
  const options = Array.isArray(question.options) ? question.options : []
  if (!options.some((option) => option.id === selected)) {
    return Response.json({ error: 'Invalid answer option' }, { status: 400 })
  }

  const isCorrect = question.correct === selected

  await recordStudyAttempt(createAdminClient(), {
    userId: user.id,
    source: 'general',
    subject: question.subject,
    topic: question.topic || question.subject,
    exam: question.exam || null,
    questionKey: `general-${question.id}`,
    isCorrect,
    timeTakenMs: timeTaken,
  })

  return Response.json({
    is_correct: isCorrect,
    correct_option_id: question.correct,
    explanation: question.explanation,
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
