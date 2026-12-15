import { randomBytes } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { recordStudyAttempt } from '@/lib/coach/record'
import { FMGE_POOL } from '@/lib/fmge/bank'
import {
  PAPER_SIZE,
  MINUTES_PER_QUESTION,
  gradePaper,
  isValidSeed,
  publicPaper,
} from '@/lib/fmge/paper'

export const dynamic = 'force-dynamic'

const MAX_TIMING_MS = 600000

async function requireUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

// Issues a fresh paper. The seed is all the client needs to come back for
// grading; the paper itself is rebuilt from it on submit.
export async function GET(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const user = await requireUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  if (FMGE_POOL.length === 0) {
    return Response.json({ error: 'No FMGE questions are available yet' }, { status: 503 })
  }

  const seed = randomBytes(8).toString('hex')
  const size = Math.min(PAPER_SIZE, FMGE_POOL.length)
  return Response.json(
    {
      seed,
      size,
      pool_size: FMGE_POOL.length,
      minutes_per_question: MINUTES_PER_QUESTION,
      questions: publicPaper(FMGE_POOL, seed, size),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}

// Grades a finished paper against the key, records each answered question for
// the coach, and returns the result with the explanations for review.
export async function POST(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const user = await requireUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  let body
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "That didn't go through. Refresh the page and try again." }, { status: 400 })
  }

  if (!isValidSeed(body?.seed)) {
    return Response.json({ error: 'This mock expired. Start a new one.' }, { status: 400 })
  }
  const answers = body?.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
    ? body.answers
    : null
  if (!answers || Object.keys(answers).length > PAPER_SIZE) {
    return Response.json({ error: "Your answers couldn't be read. Refresh the page and try again." }, { status: 400 })
  }

  const size = Math.min(PAPER_SIZE, FMGE_POOL.length)
  const graded = gradePaper(FMGE_POOL, body.seed, answers, size)
  const timings = body?.timings && typeof body.timings === 'object' ? body.timings : {}

  const admin = createAdminClient()
  const writes = graded.review
    .filter((row) => row.selected !== null)
    .map((row) => {
      const timing = Number(timings[row.id])
      return recordStudyAttempt(admin, {
        userId: user.id,
        source: 'simulate',
        subject: row.subject,
        topic: row.topic,
        exam: 'FMGE',
        questionKey: `fmge-${row.id}`,
        isCorrect: row.isCorrect,
        timeTakenMs: Number.isFinite(timing) ? Math.max(0, Math.min(MAX_TIMING_MS, timing)) : 0,
      })
    })
  const recorded = (await Promise.all(writes)).filter((result) => result.ok).length

  return Response.json(
    {
      total: graded.total,
      correct: graded.correct,
      unanswered: graded.unanswered,
      pass_line: graded.passLine,
      passed: graded.passed,
      by_subject: graded.bySubject,
      review: graded.review,
      recorded,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
