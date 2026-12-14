import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { validateUUID } from '@/lib/security/validation'
import { loadCoachSnapshot } from '@/lib/coach/snapshot'

export const dynamic = 'force-dynamic'

const MODES = ['weak_spots', 'due_cards', 'free_talk']
const DUE_CARD_LIMIT = 5

function shapeTopic(t) {
  return {
    subject: String(t?.subject || 'General').slice(0, 120),
    topic: String(t?.topic || '').slice(0, 120),
    exam: t?.exam ? String(t.exam).slice(0, 40) : null,
  }
}

// POST: start a voice session.
// The topics are read from the learner's own scored history on the server, not
// from the request body, so a session always reflects what they actually got
// wrong. Due-card mode additionally returns the cards themselves — a count
// alone cannot be spoken aloud.
//
// If migration 009 has not been applied the voice UI still works: we return a
// degraded response with no session id rather than failing the session.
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

  const mode = MODES.includes(body?.mode) ? body.mode : 'weak_spots'
  const admin = createAdminClient()

  const snapshot = await loadCoachSnapshot(admin, user.id).catch((error) => {
    console.error('[Voice session] Could not load study history:', error?.message)
    return null
  })

  // Weak spots first; a caller-supplied list is only a fallback when history
  // could not be read at all.
  const clientTopics = Array.isArray(body?.topics)
    ? body.topics.filter((t) => t && typeof t === 'object').slice(0, 10).map(shapeTopic)
    : []
  const topics = (snapshot?.weak?.length ? snapshot.weak : clientTopics).slice(0, 10).map(shapeTopic)
  const dueCards = mode === 'due_cards'
    ? (snapshot?.dueCardItems || [])
        .filter((card) => card.id && card.front)
        .slice(0, DUE_CARD_LIMIT)
        .map((card) => ({
          id: card.id,
          front: String(card.front).slice(0, 600),
          back: card.back ? String(card.back).slice(0, 900) : null,
          subject: card.subject || 'General',
        }))
    : []

  const { data, error } = await admin.from('voice_sessions').insert({
    user_id: user.id,
    mode,
    topics,
  }).select('id').single()

  const payload = {
    mode,
    topics,
    due_cards: dueCards,
    due_cards_available: snapshot?.dueCards ?? null,
    weak_available: snapshot?.weak?.length ?? 0,
  }

  if (error || !data) {
    console.error('[Voice session] Could not create session:', error?.message)
    return Response.json({ ...payload, session_id: null, degraded: true }, { headers: { 'Cache-Control': 'private, no-store' } })
  }

  return Response.json({ ...payload, session_id: data.id, degraded: false }, { headers: { 'Cache-Control': 'private, no-store' } })
}

// PATCH: end a session with an optional spoken summary.
export async function PATCH(request) {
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

  const { session_id, summary, turn_count } = body || {}
  if (!validateUUID(session_id).valid) {
    return Response.json({ error: 'Invalid session id' }, { status: 400 })
  }
  if (summary !== undefined && (typeof summary !== 'string' || summary.length > 2000)) {
    return Response.json({ error: 'Summary must be a string under 2000 characters' }, { status: 400 })
  }
  if (turn_count !== undefined && (!Number.isInteger(turn_count) || turn_count < 0 || turn_count > 500)) {
    return Response.json({ error: 'Invalid turn count' }, { status: 400 })
  }

  const admin = createAdminClient()
  const updates = { ended_at: new Date().toISOString() }
  if (summary) updates.summary = summary
  if (Number.isInteger(turn_count)) updates.turn_count = turn_count

  const { data, error } = await admin.from('voice_sessions')
    .update(updates)
    .eq('id', session_id)
    .eq('user_id', user.id)
    .select('id,summary,turn_count,ended_at')
    .maybeSingle()
  if (error) {
    console.error('[Voice session] Could not end session:', error.message)
    // A database failure must not look like a saved session to the client.
    return Response.json({ ended: false, error: 'Could not save the session summary' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } })
  }
  if (!data) {
    // The row is gone or belongs to someone else; never report a save.
    return Response.json({ ended: false }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } })
  }

  return Response.json({ ended: true, session: data }, { headers: { 'Cache-Control': 'private, no-store' } })
}
