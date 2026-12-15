import { createClient } from '@/lib/supabase/server'

export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })
  return Response.json(
    { error: 'Subscription checkout is disabled until recurring billing is configured.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
