import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { loadCoachSnapshot } from '@/lib/coach/snapshot'
import { QBANK_QUESTIONS } from '@/lib/data/qbank'

export const dynamic = 'force-dynamic'

// The coach's view of one learner: ranked weak spots, strengths, due cards and
// the single thing to study next. Scoped to the session user only.
export async function GET(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const admin = createAdminClient()
  const snapshot = await loadCoachSnapshot(admin, user.id, { qbankQuestions: QBANK_QUESTIONS })

  return Response.json(snapshot, { headers: { 'Cache-Control': 'private, no-store' } })
}
