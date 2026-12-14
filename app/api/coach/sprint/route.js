import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { loadCoachSnapshot } from '@/lib/coach/snapshot'
import { buildSprintPlan, validateSprintMinutes } from '@/lib/coach/sprint'
import { QBANK_QUESTIONS } from '@/lib/data/qbank'

export const dynamic = 'force-dynamic'

// "I have five minutes left" — one focused plan that fits the window exactly.
// The decision is rule-based and needs no AI call or tutor quota.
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

  const check = validateSprintMinutes(body?.minutes)
  if (!check.valid) return Response.json({ error: check.error }, { status: 400 })

  const admin = createAdminClient()
  const snapshot = await loadCoachSnapshot(admin, user.id, { qbankQuestions: QBANK_QUESTIONS })
  const plan = buildSprintPlan({ snapshot, minutes: check.minutes, qbankQuestions: QBANK_QUESTIONS })

  return Response.json({ plan }, { headers: { 'Cache-Control': 'private, no-store' } })
}
