import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { apiLimiter } from '@/lib/security/rate-limit'

export const runtime = 'nodejs'

const MAX_PAGE = 20000

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function identify(request) {
  const limited = await apiLimiter(request)
  if (limited) return { response: limited }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { response: json({ error: 'Please sign in again.' }, 401) }
  return { user }
}

// The position belongs to the session user, never to an id supplied by the
// browser. A missing table degrades to "no position" so the reader keeps
// working before the migration is applied.
export async function GET(request) {
  const { response, user } = await identify(request)
  if (response) return response

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('curated_reading')
    .select('subject, page, updated_at')
    .eq('user_id', user.id)
    .maybeSingle()
  if (error) return json({ progress: null })
  return json({
    progress: data ? { subject: data.subject, page: data.page, updatedAt: data.updated_at } : null,
  })
}

export async function POST(request) {
  const { response, user } = await identify(request)
  if (response) return response

  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: "That didn't go through. Refresh the page and try again." }, 400)
  }

  const subject = typeof body?.subject === 'string' ? body.subject.trim() : ''
  const page = Number(body?.page)
  if (!subject || subject.length > 120) return json({ error: 'Choose a valid notes subject.' }, 400)
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) return json({ error: 'Page is out of range.' }, 400)

  const admin = createAdminClient()
  const { error } = await admin
    .from('curated_reading')
    .upsert({ user_id: user.id, subject, page, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) return json({ saved: false }, 503)

  return json({ saved: true, subject, page })
}
