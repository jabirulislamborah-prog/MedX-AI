import { createClient } from '@/lib/supabase/server'

export async function GET() {
  return Response.json(
    { available: false, reason: 'subscription_checkout_not_configured' },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  return Response.json(
    { error: 'Paid subscription checkout is not configured' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } }
  )
}
