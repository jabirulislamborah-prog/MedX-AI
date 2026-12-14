import { createClient } from '@/lib/supabase/server'

export async function GET(request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const { data: documents } = await supabase
    .from('documents')
    .select('id,title,subject,status,created_at,source_type,file_name,generated_assets,status_message')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(100)

  if (!documents) return Response.json({ error: 'Could not load your study library' }, { status: 500 })
  return Response.json({ documents }, { headers: { 'Cache-Control': 'private, no-store' } })
}
