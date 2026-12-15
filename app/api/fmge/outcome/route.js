import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { loadCoachSnapshot } from '@/lib/coach/snapshot'
import { LAST_FMGE, parseOutcome } from '@/lib/fmge/outcome'

export const dynamic = 'force-dynamic'

// Saves the student's real FMGE result next to what MedDrill predicted for them.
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
    return Response.json({ error: "That didn't go through. Try again." }, { status: 400 })
  }
  const parsed = parseOutcome(body)
  if (!parsed) {
    return Response.json({ error: 'Check the result and score (0 to 300, pass mark 150).' }, { status: 400 })
  }

  const admin = createAdminClient()
  const snapshot = await loadCoachSnapshot(admin, user.id).catch(() => null)
  const plan = snapshot?.passPlan
  const row = {
    user_id: user.id,
    session: LAST_FMGE.session,
    outcome: parsed.outcome,
    score: parsed.score,
    predicted_score: plan?.hasData ? Math.round(plan.expectedScore) : null,
    predicted_chance: plan?.hasData ? plan.passChance : null,
    answered: plan?.answered || 0,
    plan_at_report: snapshot?.plan || null,
    carryover_requested: parsed.outcome === 'not_passed' && !!snapshot?.plan && snapshot.plan !== 'free',
    updated_at: new Date().toISOString(),
  }

  const { error } = await admin.from('fmge_outcomes').upsert(row, { onConflict: 'user_id,session' })
  if (error) {
    console.error('fmge outcome save failed', error.message)
    return Response.json({ error: "We couldn't save that. Try again in a minute." }, { status: 500 })
  }
  return Response.json({ ok: true, outcome: row.outcome, carryover: row.carryover_requested })
}
