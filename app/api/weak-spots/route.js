import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { loadCoachSnapshot } from '@/lib/coach/snapshot'

export const dynamic = 'force-dynamic'

// Weak spots as Drilly's voice mode consumes them. The snapshot covers every
// scored source (bundled QBank, curated banks, uploads, lessons, simulator), so
// voice sessions now see the same history the coach panel does.
export async function GET(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const snapshot = await loadCoachSnapshot(createAdminClient(), user.id)

  return Response.json(snapshot, { headers: { 'Cache-Control': 'private, no-store' } })
}
