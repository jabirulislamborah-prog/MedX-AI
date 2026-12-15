import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { getAIHealthReport } from '@/lib/ai/registry'
import { aiEnvForRequest } from '@/lib/ai/request-env'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 30

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left || ''))
  const b = Buffer.from(String(right || ''))
  if (!a.length || a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

// GET /api/health/ai         — cached discovery + last known provider state
// GET /api/health/ai?probe=1 — forces re-discovery and a one-token live chat probe
export async function GET(request) {
  const expectedToken = process.env.AI_HEALTH_TOKEN
  const authorization = request.headers.get('authorization') || ''
  const bearer = authorization.replace(/^Bearer\s+/i, '')
  let authorized = Boolean(expectedToken && bearer && constantTimeEqual(bearer, expectedToken))

  if (!authorized) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    authorized = Boolean(user)
  }

  if (!authorized) {
    return Response.json(
      { error: 'Please sign in again.' },
      { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
    )
  }

  const probe = new URL(request.url).searchParams.get('probe') === '1'
  const report = await getAIHealthReport({ probe, env: aiEnvForRequest(request) })

  return Response.json(report, {
    status: report.status === 'down' ? 503 : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
